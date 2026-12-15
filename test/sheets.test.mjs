import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { readSnapshot } from '../lib/sheets.mjs';
import { sheetsHandler } from '../lib/sheets-route.mjs';
import { financialInsights } from '../preview/analysis.mjs';

const family = '11111111-0000-4000-8000-000000000001';
const user = '22222222-0000-4000-8000-000000000002';
const bearer = 'Bearer fixture.fixture.fixture123';
const config = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://project.invalid',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-fixture',
  JARVIS_SHEETS_FAMILY_ID: family,
  JARVIS_SHEET_ID: 'private-fixture',
  JARVIS_SHEET_YEAR: '2027',
  GOOGLE_SERVICE_ACCOUNT_JSON: '{}',
};
const snapshot = {
  valueRanges: [
    { values: [
      ['Mês','Renda familiar','Despesas base','C6 base','C6 atualizado','Carrefour base','Carrefour atualizado','Despesas extras','Reserva desejada','Saldo livre'],
      ['Janeiro', 500, 200, 0, 0, 0, 0, 0, 10, 290],
      ['fevereiro', '', 200, 0, 0, 0, 0, 0, '', ''],
    ] },
    { values: [
      ['ID importação','Data compra','Competência','Banco','Final cartão','Titular','Descrição','Categoria','Valor parcela','Parcela atual','Total parcelas','Status','Origem'],
      ['SYNTHETIC-1', 46388, '2027-01', '', '0001', '', 'Mercado teste', 'Alimentação', 12.34],
    ] },
    { values: [
      ['ID fatura','Banco','Final cartão','Titular','Competência','Vencimento','Total informado','Total lançado','Diferença','Status pagamento','Origem'],
    ] },
  ],
};
const reply = (body, status = 200) => Response.json(body, { status });

async function run(handler, { method = 'GET', authorization } = {}) {
  const headers = new Map();
  const res = {
    setHeader: (name, value) => headers.set(name, value),
    end(body) { this.body = JSON.parse(body); },
  };
  await handler({ method, headers: { authorization } }, res);
  return { status: res.statusCode, body: res.body, headers };
}

test('a planilha mantém zero e células em branco distintos', () => {
  const result = readSnapshot(snapshot, '2027');
  assert.deepEqual(result.forecasts[1], { period: '2027-02', income: null, reserve: null, available: null });
  assert.equal(result.forecasts[0].available, 290);
  assert.equal(result.transactionCount, 1);
  assert.equal(result.transactions[0].date, '2027-01-01');
  assert.equal(result.transactions[0].amount, 12.34);
  assert.equal(result.invoiceCount, 0);
});

test('mudanças no esquema ou meses repetidos são rejeitados', () => {
  const changed = structuredClone(snapshot);
  changed.valueRanges[0].values[0][0] = 'Período';
  assert.throws(() => readSnapshot(changed, '2027'), /headers/);
  const repeated = structuredClone(snapshot);
  repeated.valueRanges[0].values.push(repeated.valueRanges[0].values[1]);
  assert.throws(() => readSnapshot(repeated, '2027'), /month/);
});

test('requisição anônima ou método de escrita nunca alcança os provedores', async () => {
  const handler = sheetsHandler(config, () => assert.fail('Unexpected provider'));
  const result = await run(handler);
  assert.equal(result.status, 401);
  assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await run(handler, { method: 'POST', authorization: bearer })).status, 405);
});

test('sessão inválida e conta fora da família não consultam a planilha', async () => {
  const invalid = sheetsHandler(config, async url => {
    assert.equal(url.pathname, '/auth/v1/user');
    return reply({}, 401);
  });
  assert.equal((await run(invalid, { authorization: bearer })).status, 401);

  const outsider = sheetsHandler(config, async url => {
    if (url.pathname === '/auth/v1/user') return reply({ id: user });
    assert.equal(url.pathname, '/rest/v1/jarvis_family_members');
    assert.equal(url.searchParams.get('family_id'), 'eq.' + family);
    return reply([]);
  });
  assert.equal((await run(outsider, { authorization: bearer })).status, 403);
});

test('membro usa escopo Google somente leitura e consulta as três abas', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const configured = { ...config, GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
    client_email: 'fixture@project.invalid',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  }) };
  const handler = sheetsHandler(configured, async (url, init) => {
    if (url.pathname === '/auth/v1/user') return reply({ id: user, is_anonymous: false });
    if (url.pathname === '/rest/v1/jarvis_family_members') return reply([{ family_id: family }]);
    if (url === 'https://oauth2.googleapis.com/token') {
      const payload = JSON.parse(Buffer.from(init.body.get('assertion').split('.')[1], 'base64url'));
      assert.equal(payload.scope, 'https://www.googleapis.com/auth/spreadsheets.readonly');
      return reply({ access_token: 'google-fixture' });
    }
    assert.equal(url.origin, 'https://sheets.googleapis.com');
    assert.equal(url.searchParams.getAll('ranges').length, 3);
    assert.equal(init.headers.Authorization, 'Bearer google-fixture');
    return reply(snapshot);
  });
  const result = await run(handler, { authorization: bearer });
  assert.equal(result.status, 200);
  assert.equal(result.body.invoiceCount, 0);
  assert.equal(result.body.forecasts[0].available, 290);
  assert.doesNotMatch(JSON.stringify(result.body), /fixture/);
});

test('análise respeita a competência e soma valores em centavos', () => {
  const result = financialInsights({
    rows: [
      { happened_on: '2026-12-30', period_month: '2027-01-01', amount: '0.10', kind: 'expense', category_id: 'a' },
      { happened_on: '2027-01-01', amount: '0.20', kind: 'expense', category_id: 'a' },
      { happened_on: '2027-01-05', amount: '3.00', kind: 'income' },
      { happened_on: '2027-02-01', amount: '99.00', kind: 'expense' },
    ],
    categories: [{ id: 'a', name: 'Mercado' }],
    month: '2027-01',
    forecasts: [{ period: '2027-01', available: 0 }],
  });
  assert.equal(result.balance, 270);
  assert.deepEqual(result.largest, ['Mercado', 30]);
  assert.equal(result.forecast.available, 0);
});

test('classificação local aprende com categorias confirmadas e deixa ambiguidades para revisão', async () => {
  const { learnCategory } = await import('../preview/analysis.mjs');
  const categories = [{ id: 'a', name: 'Mercado' }, { id: 'b', name: 'Outros' }];
  const sample = { kind: 'expense', description: 'Compra Mercado Central 02/04' };
  const known = [{ ...sample, category_id: 'a' }];
  assert.equal(learnCategory('Compra Mercado Central 03/04', known, categories), 'Mercado');
  assert.equal(learnCategory('Compra Mercado Central', [...known, { ...sample, category_id: 'b' }], categories), null);
});
