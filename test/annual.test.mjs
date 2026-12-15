import assert from 'node:assert/strict';
import { test } from 'node:test';
import { annualActual, annualProjection, readAnnualTransactions } from '../preview/annual-data.mjs';

test('realizado usa competência, soma em centavos e agrupa despesas por categoria', () => {
  const result = annualActual(2026, [
    { happened_on: '2025-12-31', period_month: '2026-01-01', amount: '0.10', kind: 'expense', category_id: 'a' },
    { happened_on: '2026-01-09', amount: '0.20', kind: 'expense', category_id: 'a' },
    { happened_on: '2026-01-20', amount: '40.00', kind: 'income' },
    { happened_on: '2026-06-01', amount: '2.55', kind: 'expense' },
    { happened_on: '2026-12-31', period_month: '2027-01-01', amount: '500.00', kind: 'expense' },
  ], [{ id: 'a', name: 'Alimentação' }]);

  assert.equal(result.months.length, 12);
  assert.equal(result.months[0].month, 'Jan/26');
  assert.equal(result.months[11].month, 'Dez/26');
  assert.equal(result.months[0].expense, 30);
  assert.equal(result.months[1].count, 0);
  assert.equal(result.totals.count, 4);
  assert.equal(result.totals.balance, 3715);
  assert.deepEqual(result.categories, [['Sem categoria', 255], ['Alimentação', 30]]);
});

test('projeção mantém meses sem valor em aberto e distingue zero de ausência', () => {
  const result = annualProjection(2027, [
    { period: '2027-01', income: 2000, reserve: 300, available: -25 },
    { period: '2027-02', income: null, reserve: 0, available: null },
    { period: '2027-03', income: 100, expense: 0, reserve: null, available: null },
    { period: '2028-01', income: 9999, reserve: 0, available: 9999 },
  ]);
  assert.equal(result.coverage, 3);
  assert.equal(result.months[0].month, 'Jan/27');
  assert.equal(result.months[11].month, 'Dez/27');
  assert.equal(result.months[0].expense, 172500);
  assert.equal(result.months[0].balance, -2500);
  assert.equal(result.months[1].income, null);
  assert.equal(result.months[1].expense, null);
  assert.equal(result.months[2].expense, 0);
  assert.deepEqual(result.totals.income, { value: 210000, months: 2 });
  assert.deepEqual(result.totals.reserve, { value: 30000, months: 2 });
  assert.deepEqual(annualProjection(2029, []).totals.balance, { value: null, months: 0 });
});

test('leitura anual busca todas as páginas e separa buscas de competência e data de lançamento', async () => {
  const period = Array.from({ length: 1212 }, (_, i) => ({ id: String(i).padStart(4, '0') }));
  const calendar = [{ id: '2001' }, { id: '2002' }];
  const calls = [];
  const rows = await readAnnualTransactions(2026, async params => {
    calls.push(params);
    const start = params.get('id')?.slice(3) ?? '';
    const input = params.get('period_month') === 'is.null' ? calendar : period;
    return input.filter(transaction => transaction.id > start).slice(0, Number(params.get('limit')));
  });
  assert.equal(rows.length, 1214);
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.find(query => query.has('happened_on')).getAll('happened_on'), ['gte.2026-01-01', 'lt.2027-01-01']);
  assert.deepEqual(calls.find(query => query.getAll('period_month').length === 2).getAll('period_month'), ['gte.2026-01-01', 'lt.2027-01-01']);
});
