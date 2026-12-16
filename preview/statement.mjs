const months = 'jan fev mar abr mai jun jul ago set out nov dez'.split(' ');
const ignored = /^(?:(?:seu |o |inclusao de )?(?:pagamento|pagto|pgto)(?:\s+(?:recebido|efetuado|realizado|da fatura|via|em|confirmado))?\b|estorno\b|reembolso\b|credito (?:de|na)\b|total\b|saldo anterior\b|limite\b)/;
const amountAtEnd = /(?:([+−-])\s*)?(?:R\s*\$\s*)?(?:([+−-])\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+)[,.]\s*\d{2})\s*(BRL|[DC−-])?$/i;

const simplify = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function readAmount(line) {
  const match = line.match(amountAtEnd);
  if (!match || /[\d.,]/.test(line[match.index - 1] ?? '')) return null;
  const raw = match[3].replace(/\s/g, '');
  const value = Number(raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw);
  const credit = [match[1], match[2], match[4]?.toUpperCase()].some(mark => ['-', '−', 'C'].includes(mark));
  return { value, credit, before: line.slice(0, match.index).trim() };
}

function readDate(line, billingMonth) {
  const [billingYear, billingNumber] = billingMonth.split('-').map(Number);
  const iso = line.match(/^(\d{4})-(\d{2})-(\d{2})(?=\s|$)/);
  const numeric = line.match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{4}|\d{2}))?(?=\s|$)/);
  const named = simplify(line).match(/^(\d{1,2})(?:\s+(?:de\s+)?|[-/])([a-z]{3})[a-z]*\.?(?:\s+(?:de\s+)?(\d{4}))?(?=\s|$)/);
  let numbers;
  if (iso) numbers = [Number(iso[3]), Number(iso[2]), Number(iso[1]), iso[0].length];
  else if (numeric) numbers = [Number(numeric[1]), Number(numeric[2]), Number(numeric[3]), numeric[0].length];
  else if (named && months.includes(named[2])) numbers = [Number(named[1]), months.indexOf(named[2]) + 1, Number(named[3]), named[0].length];
  else return null;
  const [day, month, explicit, end] = numbers;
  const year = explicit ? (explicit < 100 ? 2000 + explicit : explicit) : billingYear - (month > billingNumber ? 1 : 0);
  const date = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  const calendar = new Date(date + 'T00:00:00Z');
  return Number.isFinite(calendar.getTime()) && calendar.toISOString().slice(0, 10) === date
    ? { date, rest: line.slice(end).trim(), inferredYear: !explicit } : null;
}

export function installmentHint(description) {
  const pair = simplify(description).match(/(?:^|[^\d/])(\d{1,2})\s*(?:\/|\bde\b)\s*(\d{1,2})(?![\d/])/);
  if (pair && +pair[1] > 0 && +pair[2] > 1 && +pair[1] <= +pair[2]) {
    return { installmentNumber: +pair[1], installmentCount: +pair[2] };
  }
  const total = simplify(description).match(/\bparc(?:elad[oa])?\.?\s*(?:em\s*)?(\d{1,2})\s*x\b/);
  return { installmentNumber: null, installmentCount: total && +total[1] > 1 ? +total[1] : null };
}

const categoryLine = /^(serviços?|servicos?|outros?|casa|automobile|automóvel|automovel|vestuário|vestuario|alimentação|alimentacao|saúde|saude|transporte|supermercados?|supermarket|restaurantes?|lazer|educação|educacao)\s+(.+)$/i;

function cardEnding(line) {
  return line.match(/\bcart[aã]o\s+(?:com\s+)?final\s*:?\s*(\d{4})\b/i)?.[1] ??
    line.match(/\b\d{4,8}(?=[*x•·\s"'“”r]{2,15}\d{4}\b)(?:[*x•·\s"'“”r]*[*x•·][*x•·\s"'“”r]*)(\d{4})\b/i)?.[1] ?? null;
}

function estimatedDate(entry, hint, billingMonth) {
  if (!entry.inferredYear || !(hint.installmentNumber > 12)) return entry.date;
  const [year, month] = billingMonth.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - hint.installmentNumber, 1));
  const purchaseMonth = Number(entry.date.slice(5, 7));
  const purchaseYear = first.getUTCFullYear() - (purchaseMonth > first.getUTCMonth() + 1 ? 1 : 0);
  const date = purchaseYear + entry.date.slice(4);
  const day = new Date(date + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === date ? date : entry.date;
}

export function statementDraft(text, billingMonth) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(billingMonth)) return { rows: [], total: null, cardEndings: [], cardTotal: null, statementLike: false };
  const result = [];
  const totals = new Set();
  const cards = new Set();
  const cardTotals = new Set();
  let pending;
  let last;
  let headerCard;

  function append(entry, description, amount) {
    if (!/\p{L}/u.test(description) || ignored.test(simplify(description))) return;
    const hint = installmentHint(description);
    last = {
      date: estimatedDate(entry, hint, billingMonth),
      inferredYear: entry.inferredYear,
      description, amount, ...hint,
      cardLastFour: headerCard ?? null,
    };
    result.push(last);
  }

  function collect(entry) {
    const amount = readAmount(entry.rest);
    if (!amount) return false;
    if (!amount.credit && amount.value > 0) append(entry, amount.before, amount.value);
    else last = null;
    return true;
  }

  function flushIncomplete() {
    if (pending && tableHeader && !/\s[-−]$/.test(pending.rest)) {
      const description = pending.rest.replace(/(\b\d{1,2}\s*\/\s*\d{1,2})\s+[\d., ]+$/, '$1')
        .replace(/\s+\d{1,3}[,.]\d?\s*$/, '').trim();
      append(pending, description, null);
    }
    pending = null;
  }

  const lines = text.split(/[\r\n]+/).flatMap(source => {
    const line = source.replace(/\s+/g, ' ').trim();
    const pieces = [];
    let offset = 0;
    const possible = line.matchAll(/\s+(?=\d{1,2}\s*[/.-]\s*\d{1,2}(?:\s*[/.-]\s*\d{2,4})?\s|\d{4}-\d{2}-\d{2}\s)/g);
    for (const boundary of possible) {
      const before = line.slice(offset, boundary.index);
      if (readAmount(before) && readDate(line.slice(boundary.index).trim(), billingMonth)) {
        pieces.push(before);
        offset = boundary.index + boundary[0].length;
      }
    }
    pieces.push(line.slice(offset));
    return pieces.filter(Boolean);
  });
  const tableHeader = /\b(?:lancamentos:\s*compras|data\s+estabelecimento|total (?:da|desta) fatura)\b/i.test(simplify(text));
  for (const [index, line] of lines.entries()) {
    const plain = simplify(line);
    if (/^lancamentos\s*:\s*compras/.test(plain)) {
      flushIncomplete();
      last = null;
      continue;
    }
    if (/^lancamentos\s+(?:no|do)\s+cartao\b/.test(plain)) {
      const amount = readAmount(line);
      if (amount && !amount.credit && amount.value > 0) cardTotals.add(amount.value);
      flushIncomplete();
      last = null;
      continue;
    }
    const ending = cardEnding(line);
    if (ending) {
      cards.add(ending);
      if (last && /^cart[aã]o/i.test(line)) last.cardLastFour = ending;
      else headerCard = ending;
      continue;
    }
    const detail = line.match(categoryLine);
    if (detail) {
      if (pending) flushIncomplete();
      if (last) {
        last.documentCategory = detail[1];
        last.location = detail[2];
      }
      continue;
    }
    if (/^(?:(?:valor )?total (?:da|desta) fatura|total a pagar|valor da fatura)\b/.test(plain)) {
      const price = readAmount(line) ?? readAmount(lines[index + 1] ?? '');
      if (price && !price.credit && price.value > 0) totals.add(price.value);
      flushIncomplete();
      continue;
    }
    const dated = readDate(line, billingMonth);
    const continuation = pending?.rest && installmentHint(line).installmentCount &&
      (!dated?.rest || readAmount(dated.rest)?.before === '');
    if (dated && !continuation) {
      flushIncomplete();
      last = null;
      pending = collect(dated) ? null : { ...dated, lines: 0 };
      continue;
    }
    const damagedDate = tableHeader && line.match(/^(\d{3,4}|--\/--)\s+(.+)$/u);
    if (damagedDate) {
      const amount = readAmount(damagedDate[2]);
      const eligible = amount ? !amount.credit && amount.value > 0 : damagedDate[1] === '--/--';
      if (eligible) {
        flushIncomplete();
        last = null;
        append({ date: '', inferredYear: false }, amount?.before ?? damagedDate[2], amount?.value ?? null);
        if (last) last.reviewDate = true;
        continue;
      }
    }
    if (!pending) continue;
    if (ignored.test(plain) || /^(?:data\s+|vencimento\b|\*{2,}|continua\b|pagina\b)/.test(plain)) {
      flushIncomplete();
      continue;
    }
    pending.rest = (pending.rest + ' ' + line).trim();
    pending.lines++;
    if (collect(pending)) pending = null;
    else if (pending.lines >= 3) flushIncomplete();
  }
  flushIncomplete();
  return {
    rows: result,
    total: totals.size === 1 ? [...totals][0] : null,
    cardEndings: [...cards],
    cardTotal: cardTotals.size === 1 ? [...cardTotals][0] : null,
    statementLike: tableHeader || cards.size > 0 || result.length >= 2,
  };
}
