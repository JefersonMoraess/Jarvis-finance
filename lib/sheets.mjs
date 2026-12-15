const months = 'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ');

export const ranges = [
  "'Jarvis - Painel'!A3:J15",
  "'Jarvis - Lançamentos'!A1:M",
  "'Jarvis - Faturas'!A1:K",
];

const headers = [
  'Mês|Renda familiar|Despesas base|C6 base|C6 atualizado|Carrefour base|Carrefour atualizado|Despesas extras|Reserva desejada|Saldo livre',
  'ID importação|Data compra|Competência|Banco|Final cartão|Titular|Descrição|Categoria|Valor parcela|Parcela atual|Total parcelas|Status|Origem',
  'ID fatura|Banco|Final cartão|Titular|Competência|Vencimento|Total informado|Total lançado|Diferença|Status pagamento|Origem',
];

function amount(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Invalid monetary cell');
  }
  return value;
}

function sheetDate(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1 || value > 100000) {
    return typeof value === 'string' ? value : '';
  }
  return new Date(Date.UTC(1899, 11, 30 + Math.floor(value))).toISOString().slice(0, 10);
}

export function readSnapshot({ valueRanges }, year) {
  if (!Array.isArray(valueRanges) || valueRanges.length !== headers.length) {
    throw new Error('Missing sheet');
  }

  const sheets = valueRanges.map(({ values }, index) => {
    if (!Array.isArray(values) || values[0]?.join('|') !== headers[index]) {
      throw new Error('Unexpected sheet headers');
    }
    return values.slice(1).filter(row => row.some(value => value != null && value !== ''));
  });

  const seen = new Set();
  const forecasts = sheets[0].map(row => {
    const month = months.indexOf(String(row[0]).trim().toLowerCase()) + 1;
    if (!month || seen.has(month)) throw new Error('Unexpected forecast month');
    seen.add(month);
    return {
      period: year + '-' + String(month).padStart(2, '0'),
      income: amount(row[1]),
      reserve: amount(row[8]),
      available: amount(row[9]),
    };
  });

  return {
    forecasts: forecasts.sort((a, b) => a.period.localeCompare(b.period)),
    transactionCount: sheets[1].length,
    invoiceCount: sheets[2].length,
    transactions: sheets[1].map(row => ({
      date: sheetDate(row[1]),
      period: sheetDate(row[2]),
      description: String(row[6] ?? ''),
      category: String(row[7] ?? ''),
      amount: amount(row[8]),
      status: String(row[11] ?? ''),
    })),
    invoices: sheets[2].map(row => ({
      bank: String(row[1] ?? ''),
      lastFour: typeof row[2] === 'number' ? String(row[2]).padStart(4, '0') : String(row[2] ?? ''),
      period: sheetDate(row[4]),
      due: sheetDate(row[5]),
      total: amount(row[6]),
      recorded: amount(row[7]),
      difference: amount(row[8]),
      status: String(row[9] ?? ''),
    })),
  };
}
