import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmUniqueRead, printedCardTotal } from '../preview/reconcile-amounts.mjs';

test('usa somente valores observados para corrigir uma divergência quando há solução única', () => {
  const rows = [{ amount: '12,30', observed: [] }, { amount: null, observed: ['10,00', '19,00'] }];
  assert.deepEqual(confirmUniqueRead(rows, 3130), [1230, 1900]);
  assert.equal(confirmUniqueRead(rows, 2500), null);
});

test('deixa o resultado em aberto quando há mais de uma combinação possível', () => {
  const rows = [{ amount: null, observed: ['10,00', '20,00'] }, { amount: null, observed: ['10,00', '20,00'] }];
  assert.equal(confirmUniqueRead(rows, 3000), null);
});

test('confirma opções fixas somente se houver leitura em todas as linhas e total correto', () => {
  const rows = [{ amount: null, observed: ['15.00'] }, { amount: '5,00', observed: [] }];
  assert.deepEqual(confirmUniqueRead(rows, 2000), [1500, 500]);
  assert.equal(confirmUniqueRead([...rows, { amount: null, observed: [] }], 2000), null);
});

test('usa o subtotal de lançamentos, sem confundir com o total da fatura', () => {
  assert.equal(printedCardTotal('Total da fatura 999,00\nLançamentos no cartão 1.234,56'), 123456);
  assert.equal(printedCardTotal('Lançamentos no cartão 20,00\nLançamentos no cartão 37,01'), null);
});
