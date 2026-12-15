import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readReceipt } from '../preview/receipt.mjs';

test('prefere o total efetivamente pago e ignora subtotal, troco e parcela', () => {
  const receipt = readReceipt('Subtotal 1.350,50\nValor a pagar 1.249,50\nParcela 416,50\nTroco 5,00\nVALOR PAGO R$ 1.245,90\nCartão de crédito');
  assert.deepEqual(receipt, { amount: 1245.9, paymentMethod: 'card', multipleMethods: false });
});

test('reconhece comprovante Pix com valor na linha seguinte', () => {
  const receipt = readReceipt('Comprovante de Pix\nValor\nR$ 89,40\nChave Pix');
  assert.deepEqual(receipt, { amount: 89.4, paymentMethod: 'pix', multipleMethods: false });
});

test('identifica voucher mesmo quando descrito como cartão e ignora anúncios', () => {
  const receipt = readReceipt('Pague com Pix\nTotal final 31,50\nCARTÃO VOUCHER ALIMENTAÇÃO');
  assert.equal(receipt.amount, 31.5);
  assert.equal(receipt.paymentMethod, 'voucher');
});

test('deixa a forma de pagamento em aberto quando há mais de uma', () => {
  const receipt = readReceipt('TOTAL 45,00\nPix 15,00\nCartão de débito 30,00');
  assert.deepEqual(receipt, { amount: 45, paymentMethod: null, multipleMethods: true });
});

test('não usa valor de item, subtotal, QR code ou totais conflitantes', () => {
  assert.deepEqual(readReceipt('Item 12,00\nSubtotal 12,00\nQR Code Pix'), {
    amount: null, paymentMethod: null, multipleMethods: false,
  });
  assert.equal(readReceipt('Total pago 20,00\nTotal pago 25,00').amount, null);
});

test('reconhece um pagamento explícito sem a palavra total e preserva casos mistos', () => {
  assert.deepEqual(readReceipt('Pagamento Pix de R$ 18,00'), {
    amount: 18, paymentMethod: 'pix', multipleMethods: false,
  });
  assert.deepEqual(readReceipt('Total pago 25,00\nDinheiro 10,00\nPix 15,00'), {
    amount: 25, paymentMethod: null, multipleMethods: true,
  });
  assert.equal(readReceipt('Total pago R$ - 20, 00').amount, null);
});
