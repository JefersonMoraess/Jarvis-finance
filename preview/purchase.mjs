const periodPattern = /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/;
const cap = 360;
const cash = cents => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });

function monthLabel(period) {
  const date = new Date(period + '-01T00:00:00Z');
  const short = monthFormatter.format(date).replace('.', '');
  return short.charAt(0).toUpperCase() + short.slice(1) + '/' + period.slice(2, 4);
}

function toCents(value) {
  if (value === null || value === undefined || value === '') return null;
  const cents = Math.round(Number(value) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

function periodAt(start, offset) {
  const [year, month] = start.split('-').map(Number);
  const index = year * 12 + month - 1 + offset;
  const endYear = Math.floor(index / 12);
  return endYear + '-' + String(index % 12 + 1).padStart(2, '0');
}

export function preferForecasts(saved, live) {
  const map = new Map((saved ?? []).map(row => [row.period, row]));
  for (const row of live ?? []) map.set(row.period, row);
  return [...map.values()];
}

export function suggestedFirstMonth(forecasts, current) {
  if (forecasts.some(row => row.period === current && toCents(row.available) !== null)) return current;
  return forecasts
    .filter(row => row.period > current && toCents(row.available) !== null)
    .map(row => row.period)
    .sort()[0] ?? current;
}

export function purchaseSchedule({ price, installments, firstMonth, forecasts }) {
  const total = toCents(price);
  const count = Number(installments);
  const preview = price === '' || price == null;
  const length = preview ? 12 : count;
  if (!periodPattern.test(firstMonth)) return null;
  if (!preview && (total === null || total <= 0 || !Number.isInteger(count) || count < 1 || count > cap || count > total)) return null;
  if (!periodPattern.test(periodAt(firstMonth, length - 1))) return null;

  const balances = new Map(forecasts.map(row => [row.period, toCents(row.available)]));
  const quotient = preview ? 0 : Math.floor(total / count);
  const remainder = preview ? 0 : total % count;
  const months = Array.from({ length }, (_, index) => {
    const period = periodAt(firstMonth, index);
    const available = balances.get(period) ?? null;
    const installment = preview ? null : quotient + (index < remainder ? 1 : 0);
    const after = available === null || installment === null ? null : available - installment;
    return { period, available, installment, after };
  });
  return {
    preview, months,
    missing: months.filter(month => month.available === null).length,
    shortfalls: months.filter(month => month.after !== null && month.after < 0).length,
  };
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

export function setupPurchaseSimulator({ get, feedback, getForecasts, currentMonth }) {
  const price = get('price');
  const installments = get('parts');
  const first = get('purchasefirst');
  const panel = get('purchase-results');
  let picked = false;

  function render() {
    const info = getForecasts();
    if (!picked) first.value = suggestedFirstMonth(info.rows, currentMonth());
    feedback('purchase-source', info.label);
    const schedule = purchaseSchedule({
      price: price.value, installments: installments.value, firstMonth: first.value, forecasts: info.rows,
    });
    panel.replaceChildren();
    if (!schedule || !price.validity.valid || (price.value !== '' && !installments.validity.valid)) {
      feedback('simulation', 'Confira o valor, a primeira cobrança e as parcelas. Cada parcela precisa ter pelo menos R$ 0,01.', true);
      return;
    }

    const { preview, months, shortfalls, missing } = schedule;
    let message;
    if (preview) message = missing === months.length ? 'Sem saldo projetado a partir do mês escolhido.' :
      'Informe o preço total para comparar a compra com esses saldos.';
    else if (shortfalls) {
      message = 'A compra ultrapassa o saldo previsto em ' + shortfalls + (shortfalls === 1 ? ' mês.' : ' meses.');
      if (missing) message += ' Há outros meses sem previsão.';
    }
    else if (missing) message = 'Falta previsão para ' + missing +
      (missing === 1 ? ' mês. O plano ainda não está confirmado.' : ' meses. O plano ainda não está confirmado.');
    else message = 'A compra cabe no saldo projetado em todos os meses.';
    feedback('simulation', message, shortfalls > 0);
    if (preview && missing === months.length) return;

    const table = element('table');
    table.className = 'annual-table purchase-table';
    table.setAttribute('aria-label', preview ? 'Saldo livre previsto' : 'Simulação por mês');
    const header = table.createTHead().insertRow();
    for (const label of preview ? ['Mês', 'Saldo livre'] : ['Mês', 'Saldo livre', 'Parcela', 'Após compra']) {
      const cell = element('th', label);
      cell.scope = 'col';
      header.append(cell);
    }
    const body = table.createTBody();
    for (const month of months) {
      const row = body.insertRow();
      const label = element('th', monthLabel(month.period));
      label.scope = 'row';
      row.append(label);
      const available = row.insertCell();
      available.textContent = month.available === null ? 'Sem previsão' : cash(month.available);
      if (month.available !== null && month.available < 0) available.className = 'annual-shortfall';
      if (!preview) {
        row.insertCell().textContent = cash(month.installment);
        const after = row.insertCell();
        after.textContent = month.after === null ? '—' : cash(month.after);
        if (month.after !== null && month.after < 0) after.className = 'annual-shortfall';
      }
    }
    panel.append(table);
  }

  price.addEventListener('input', render);
  installments.addEventListener('input', render);
  first.addEventListener('input', () => {
    picked = Boolean(first.value);
    render();
  });
  get('clearsimulation').onclick = () => {
    picked = false;
    price.value = '';
    installments.value = installments.defaultValue;
    render();
    price.focus();
  };
  return { render };
}
