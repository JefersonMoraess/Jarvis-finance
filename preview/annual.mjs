import { annualActual, annualProjection, readAnnualTransactions } from './annual-data.mjs';

const money = value => (value / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const amounts = [['income', 'Receitas'], ['expense', 'Despesas'], ['balance', 'Resultado']];
const estimates = [['income', 'Receitas'], ['expense', 'Despesas'], ['reserve', 'Reserva'], ['balance', 'Saldo livre']];

function element(tag, label, className) {
  const node = document.createElement(tag);
  if (label != null) node.textContent = label;
  if (className) node.className = className;
  return node;
}

function metrics(fields, totals, projected) {
  const group = element('div', null, 'annual-metrics');
  for (const [field, label] of fields) {
    const card = element('div', label, 'metric');
    const data = totals[field];
    const value = projected ? data.value : data;
    card.append(element('p', value === null ? '—' : money(value)));
    if (projected && data.months < 12 && data.months > 0) {
      card.append(element('small', data.months + ' de 12 meses'));
    }
    group.append(card);
  }
  return group;
}

function metricBar(value, limit, name, type) {
  if (value === null) return element('span', '—', 'annual-unknown');
  const bar = element('meter', null, 'annual-meter ' + type);
  bar.min = 0;
  bar.max = limit;
  bar.value = Math.abs(value);
  bar.setAttribute('aria-label', name + ' ' + money(value));
  bar.title = name + ' · ' + money(value);
  return bar;
}

function monthlyChart(months, projected) {
  const chart = element('div', null, 'annual-chart' + (projected ? ' annual-chart-projected' : ''));
  if (projected) {
    chart.append(element('h4', 'Saldo livre por mês'));
    chart.append(element('p', 'Valor previsto após despesas e reserva.', 'muted'));
  }
  const legend = element('div', null, 'annual-chart-row annual-legend');
  legend.append(element('span', 'Mês'), element('span', 'Receitas', 'income'), element('span', 'Despesas', 'expense'));
  if (projected) legend.append(element('strong', 'Saldo livre', 'annual-free'));
  chart.append(legend);

  const limit = Math.max(1, ...months.flatMap(month => [Math.abs(month.income ?? 0), Math.abs(month.expense ?? 0)]));
  const list = element('div', null, 'annual-plot');
  for (const month of months) {
    const row = element('div', null, 'annual-chart-row');
    row.append(element('strong', month.month));
    const noRecords = !projected && !month.count;
    row.append(metricBar(noRecords ? null : month.income, limit, month.month + ' · Receitas', 'income'));
    row.append(metricBar(noRecords ? null : month.expense, limit, month.month + ' · Despesas', 'expense'));
    if (projected) {
      const balance = month.balance;
      const value = element('strong', balance === null ? '—' : money(balance), 'annual-free');
      if (balance === null) value.title = 'Saldo livre sem previsão';
      else if (balance < 0) {
        value.classList.add('annual-shortfall');
        value.title = 'Déficit previsto';
      }
      row.append(value);
    }
    list.append(row);
  }
  chart.append(list);
  return chart;
}

function monthlyTable(months, fields, projected) {
  const details = element('details');
  details.append(element('summary', 'Ver valores por mês'));
  const wrapper = element('div', null, 'annual-table-wrap');
  const table = element('table', null, 'annual-table');
  table.setAttribute('aria-label', projected ? 'Valores projetados por mês' : 'Valores registrados por mês');
  const header = table.createTHead().insertRow();
  for (const label of ['Mês', ...fields.map(([, label]) => label)]) {
    const column = element('th', label);
    column.scope = 'col';
    header.append(column);
  }
  const body = table.createTBody();
  for (const month of months) {
    const row = body.insertRow();
    const label = element('th', month.month);
    label.scope = 'row';
    row.append(label);
    for (const [field] of fields) {
      const value = month[field];
      row.insertCell().textContent = value === null || (!projected && !month.count) ? '—' : money(value);
    }
  }
  wrapper.append(table);
  details.append(wrapper);
  return details;
}

function categoryChart(categories) {
  const chart = element('div', null, 'annual-chart');
  chart.append(element('h4', 'Despesas por categoria'));
  const limit = Math.max(1, ...categories.map(([, value]) => value));
  const list = element('div', null, 'annual-category-list');
  for (const [category, value] of categories) {
    const line = element('div', null, 'annual-category-row');
    line.append(element('span', category), element('strong', money(value)));
    line.append(metricBar(value, limit, category, 'expense'));
    list.append(line);
  }
  chart.append(list);
  return chart;
}

export function setupAnnualDashboard({ get, feedback, loadTransactions, getCategories, getForecasts, refreshForecasts, year }) {
  const input = get('annualyear');
  input.value = year;
  let currentLoad = 0;

  function renderProjection() {
    const nextYear = Number(input.value) + 1;
    if (!input.validity.valid) return;
    get('projectedtitle').textContent = 'Projeção de ' + nextYear;
    const source = getForecasts(nextYear);
    feedback('projectederror', source.error, Boolean(source.error));
    const projection = annualProjection(nextYear, source.rows);
    const content = get('annualprojected');
    content.replaceChildren();
    if (!projection.coverage) {
      feedback('projectedstatus', 'Não há valores projetados para esse ano.');
      return;
    }
    feedback('projectedstatus', source.label + ' · ' + projection.coverage + ' de 12 meses com dados.');
    content.append(metrics(estimates, projection.totals, true), monthlyChart(projection.months, true),
      monthlyTable(projection.months, estimates, true));
  }

  async function show() {
    if (!input.checkValidity()) return;
    const version = ++currentLoad;
    const selected = Number(input.value);
    const target = get('annualactual');
    get('actualtitle').textContent = 'Realizado em ' + selected;
    target.replaceChildren();
    feedback('actualstatus', 'Buscando lançamentos…');
    renderProjection();
    try {
      const transactions = await readAnnualTransactions(selected, loadTransactions);
      if (version !== currentLoad) return;
      const actual = annualActual(selected, transactions, getCategories());
      if (!actual.totals.count) {
        feedback('actualstatus', 'Nenhum lançamento registrado no app para esse ano.');
        return;
      }
      const count = actual.totals.count.toLocaleString('pt-BR');
      feedback('actualstatus', count + (actual.totals.count === 1 ? ' lançamento registrado no app.' : ' lançamentos registrados no app.'));
      target.append(metrics(amounts, actual.totals, false), monthlyChart(actual.months, false),
        monthlyTable(actual.months, amounts, false));
      if (actual.categories.length) target.append(categoryChart(actual.categories));
    } catch {
      if (version === currentLoad) feedback('actualstatus', 'Não foi possível carregar os lançamentos do ano.', true);
    }
  }

  input.addEventListener('change', show);
  get('annualupdate').addEventListener('click', () => {
    if (!input.reportValidity()) return;
    show();
    refreshForecasts();
  });
  return { show, renderProjection };
}
