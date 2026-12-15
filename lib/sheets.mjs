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
  };
}
