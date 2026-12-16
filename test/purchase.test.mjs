import assert from 'node:assert/strict';
import { test } from 'node:test';
import { preferForecasts, purchaseSchedule, suggestedFirstMonth } from '../preview/purchase.mjs';

test('distribui centavos, compara o saldo mensal e conserva o total da compra', () => {
  const result = purchaseSchedule({
    price: '100.00', installments: 3, firstMonth: '2026-12',
    forecasts: [{ period: '2026-12', available: 34 }, { period: '2027-01', available: 33 }, { period: '2027-02', available: 0 }],
  });
  assert.deepEqual(result.months.map(month => [month.period, month.installment, month.after]), [
    ['2026-12', 3334, 66], ['2027-01', 3333, -33], ['2027-02', 3333, -3333],
  ]);
  assert.equal(result.months.reduce((sum, month) => sum + month.installment, 0), 10000);
  assert.equal(result.shortfalls, 2);
  assert.equal(result.missing, 0);
});

test('distingue saldo zero, negativo e mês sem previsão', () => {
  const result = purchaseSchedule({
    price: '50.01', installments: 3, firstMonth: '2027-01',
    forecasts: [{ period: '2027-01', available: -1 }, { period: '2027-02', available: null }],
  });
  assert.equal(result.months[0].after, -1767);
  assert.equal(result.months[1].after, null);
  assert.equal(result.months[2].after, null);
  assert.equal(result.missing, 2);
  assert.equal(result.shortfalls, 1);
});

test('mostra os saldos antes de informar um preço e começa no primeiro mês com dados', () => {
  const forecasts = [{ period: '2027-01', available: null }, { period: '2027-02', available: 0 }, { period: '2027-03', available: 150 }];
  const firstMonth = suggestedFirstMonth(forecasts, '2026-12');
  assert.equal(firstMonth, '2027-02');
  const result = purchaseSchedule({ price: '', installments: 1, firstMonth, forecasts });
  assert.equal(result.months.length, 12);
  assert.equal(result.months[0].available, 0);
  assert.equal(result.months[1].available, 15000);
  assert.equal(result.months[1].installment, null);
});

test('a planilha prevalece sobre o saldo gravado e parcelas inválidas não são simuladas', () => {
  const forecasts = preferForecasts([{ period: '2027-01', available: 900 }], [{ period: '2027-01', available: null }]);
  assert.equal(forecasts[0].available, null);
  for (const installments of [0, 1.5, 361, 999, '']) {
    assert.equal(purchaseSchedule({ price: '25.00', installments, firstMonth: '2027-01', forecasts }), null);
  }
  assert.equal(purchaseSchedule({ price: '0.01', installments: 2, firstMonth: '2027-01', forecasts }), null);
});
