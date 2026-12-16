import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installmentHint, statementDraft } from '../preview/statement.mjs';
import { pageLines } from '../preview/documents.mjs';

test('fatura com datas brasileiras, parcelas, compra à vista e crédito', () => {
  const result = statementDraft([
    'TOTAL DESTA FATURA R$ 1.450,00',
    '05/12 LOJA CENTRAL PARC 02/10 R$ 115,99',
    '06 DEZ. MERCADO LOCAL 49,00',
    '07.12 PAGAMENTO DA FATURA - R$ 765,00',
    '08/12 REEMBOLSO REF 541 21,00 C',
    '09/12 COMPRA ESTORNADA R$ - 40,00',
  ].join('\n'), '2026-12');
  assert.equal(result.total, 1450);
  assert.deepEqual(result.rows, [
    { date: '2026-12-05', description: 'LOJA CENTRAL PARC 02/10', amount: 115.99, installmentNumber: 2, installmentCount: 10 },
    { date: '2026-12-06', description: 'MERCADO LOCAL', amount: 49, installmentNumber: null, installmentCount: null },
  ]);
});

test('reúne texto quebrado em linhas, recupera virada de ano e separa colunas', () => {
  const result = statementDraft([
    '30/12',
    'LOJA ONLINE',
    '02/04',
    'R$ 104,15',
    '01/01 LIVRARIA 20,00 02/01 TAXI 33,90',
  ].join('\n'), '2027-01');
  assert.deepEqual(result.rows.map(row => [row.date, row.amount, row.installmentNumber, row.installmentCount]), [
    ['2026-12-30', 104.15, 2, 4], ['2027-01-01', 20, null, null], ['2027-01-02', 33.9, null, null],
  ]);
  assert.deepEqual(installmentHint('LOJA PARCELADO EM 8X'), { installmentNumber: null, installmentCount: 8 });
});

test('reconstrói linhas do PDF por coordenadas mesmo quando o texto vem fora de ordem', () => {
  const item = (str, x, y) => ({ str, transform: [1, 0, 0, 1, x, y] });
  const content = { items: [item('25,90',390,200),item('MERCADO',60,201),item('06/12',20,190),item('05/12',20,200)] };
  assert.equal(pageLines(content), '05/12 MERCADO 25,90\n06/12');
});

test('aceita parcela e valor na linha seguinte à descrição', () => {
  const answer = statementDraft('19/12 PAPELARIA DO CENTRO\n02/06 29,90', '2026-12');
  assert.deepEqual(answer.rows.map(row => [row.date, row.installmentNumber, row.installmentCount, row.amount]), [
    ['2026-12-19', 2, 6, 29.9],
  ]);
});
