export const paymentLabels = Object.freeze({ card: 'Cartão', voucher: 'Voucher', pix: 'Pix' });

const currency = /(?<![\d.,])(?:r\s*\$\s*(?:\d{1,3}(?:\.\d{3})+|\d+)(?:[,.]\d{2})?|(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}|\d+\.\d{2})(?![\d.,])/gi;

function moneyValues(line) {
  const normalizedLine = line.replace(/([,.])\s+(\d{2})(?=\D|$)/g, '$1$2');
  return [...normalizedLine.matchAll(currency)].flatMap(match => {
    if (/-\s*$/.test(normalizedLine.slice(0, match.index))) return [];
    const number = match[0].replace(/^r\s*\$\s*/i, '');
    const normalized = number.includes(',') ? number.replace(/\./g, '').replace(',', '.') :
      /\.\d{3}$/.test(number) ? number.replace(/\./g, '') : number;
    const value = Number(normalized);
    return Number.isFinite(value) && value > 0 ? [value] : [];
  });
}

function paymentMethods(lines) {
  const methods = new Set();
  for (const line of lines) {
    if (/\b(?:pague|aceitamos|opcoes|disponivel|qr\s*code|chave|desconto|estorno|reembolso|cancelado)\b/.test(line)) continue;

    const voucher = /\b(?:voucher|vale[-\s]+(?:alimentacao|refeicao)|ticket restaurante|alelo|sodexo|pluxee|vr beneficios)\b/.test(line);
    const card = /\b(?:cartao|credito|debito|visa|mastercard|elo)\b/.test(line) &&
      !/\b(?:nota de credito|limite|credito disponivel|debito automatico|credito em conta)\b/.test(line);
    if (voucher) methods.add('voucher');
    else if (card) methods.add('card');
    if (/\bpix\b/.test(line)) methods.add('pix');
    if (/^(?:(?:forma de pagamento|pagamento)[:\s]+)?(?:dinheiro|boleto)\b/.test(line)) methods.add('other');
  }
  return methods;
}

function totalRank(line, pixReceipt) {
  if (/\b(?:sub\s*total|troco|desconto|parcelas?|tributos?|impostos?|taxas?|estorno|reembolso|saldo|minimo|cancelado)\b/.test(line)) return 0;
  if (/\b(?:(?:valor|total)(?:\s+total)?\s+(?:pago|debitado|transferido|enviado)|pagamento\s+de)\b/.test(line)) return 4;
  if (/\b(?:total\s+(?:geral|final|liquido|a pagar)|valor\s+(?:a pagar|da compra|da transacao|do pix))\b/.test(line)) return 3;
  if (/\b(?:total(?:\s+rs)?|valor total)\b/.test(line) && !/\b(?:itens|produtos|servicos|quantidade|qtd)\b/.test(line)) return 2;
  if (pixReceipt && /^valor(?:\s|:|$)/.test(line)) return 1;
  return 0;
}

export function readReceipt(text) {
  const lines = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/\r?\n/)
    .map(line => line.trim().replace(/[\t ]+/g, ' ')).filter(Boolean);
  const methods = paymentMethods(lines);
  const pixReceipt = methods.has('pix') &&
    lines.some(line => /\b(?:comprovante|transferencia|pagamento realizado)\b/.test(line));
  let highestRank = 0;
  let totals = new Set();
  for (let i = 0; i < lines.length; i++) {
    const rank = totalRank(lines[i], pixReceipt);
    if (!rank || rank < highestRank) continue;
    let values = moneyValues(lines[i]);
    if (!values.length && /^(?:r\s*\$\s*)?[\d.,]+(?:\s*brl)?$/.test(lines[i + 1] ?? '')) {
      values = moneyValues(lines[i + 1]);
    }
    if (!values.length) continue;
    if (rank > highestRank) {
      highestRank = rank;
      totals = new Set();
    }
    for (const value of values) totals.add(value);
  }
  const method = methods.size === 1 ? [...methods][0] : null;
  if (!totals.size && method && method !== 'other') {
    for (const line of lines) {
      if (/\b(?:pagamento|pago|transferido|transacao)\b/.test(line) && paymentMethods([line]).has(method)) {
        for (const value of moneyValues(line)) totals.add(value);
      }
    }
  }
  return {
    amount: totals.size === 1 ? [...totals][0] : null,
    paymentMethod: method === 'other' ? null : method,
    multipleMethods: methods.size > 1,
  };
}
