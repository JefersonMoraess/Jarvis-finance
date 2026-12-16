export function amountCents(value) {
  if (typeof value !== 'string' || !/^(?:\d{1,3}(?:\.\d{3})+|\d+)[,.]\d{2}$/.test(value)) return null;
  const raw = value.includes(',') ? value.replace(/\./g, '').replace(',', '.') : value;
  const cents = Math.round(Number(raw) * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function printedCardTotal(text) {
  const candidates = text.normalize('NFD').replace(/\p{M}/gu, '').split(/\r?\n/)
    .map(line => line.match(/^\s*lancamentos\s+(?:no|do)\s+cartao\b.*?((?:\d{1,3}(?:\.\d{3})+|\d+)[,.]\d{2})\s*$/i)?.[1])
    .map(amountCents).filter(value => value !== null);
  const unique = new Set(candidates);
  return unique.size === 1 ? candidates[0] : null;
}

export function reconcileAmounts(rows, expected) {
  if (!(expected > 0) || !rows.length) return null;
  const current = rows.map(row => amountCents(row.amount));
  if (current.every(value => value !== null) && current.reduce((sum, value) => sum + value, 0) === expected) return current;

  const options = rows.map(row => [...new Set([row.amount, ...row.observed].map(amountCents).filter(value => value !== null))]);
  for (const list of options) list.sort((a, b) => a - b);
  if (options.some(list => !list.length)) return null;

  const result = options.map(list => list[0]);
  const fixed = options.reduce((sum, list) => sum + (list.length === 1 ? list[0] : 0), 0);
  const uncertain = options.flatMap((values, index) => values.length > 1 ? [{ values, index }] : []);
  if (!uncertain.length || uncertain.length > 20) return null;

  const target = expected - fixed;
  const min = new Array(uncertain.length + 1).fill(0);
  const max = [...min];
  for (let i = uncertain.length - 1; i >= 0; i--) {
    min[i] = min[i + 1] + uncertain[i].values[0];
    max[i] = max[i + 1] + uncertain[i].values.at(-1);
  }
  let states = new Map([[0, { choices: [], ways: 1 }]]);
  for (const [index, item] of uncertain.entries()) {
    const next = new Map();
    for (const [sum, state] of states) {
      for (const value of item.values) {
        const total = sum + value;
        if (total + min[index + 1] > target || total + max[index + 1] < target) continue;
        const previous = next.get(total);
        next.set(total, { choices: previous?.choices ?? [...state.choices, value], ways: Math.min(2, (previous?.ways ?? 0) + state.ways) });
      }
    }
    if (!next.size || next.size > 12000) return null;
    states = next;
  }

  const solution = states.get(target);
  if (solution?.ways !== 1) return null;
  for (const [index, item] of uncertain.entries()) result[item.index] = solution.choices[index];
  return result;
}

/** When every OCR alternative is fixed but some rows lacked a consensus, confirm only the printed sum. */
export function confirmUniqueRead(rows, expected) {
  if (expected == null) return null;
  const choices = rows.map(row => [...new Set([row.amount, ...row.observed].map(amountCents).filter(value => value !== null))]);
  if (choices.every(list => list.length === 1)) {
    const values = choices.map(list => list[0]);
    return values.reduce((sum, value) => sum + value, 0) === expected ? values : null;
  }
  return reconcileAmounts(rows, expected);
}
