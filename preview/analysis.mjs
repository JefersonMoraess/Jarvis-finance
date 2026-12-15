export function financialInsights({ rows, categories, month, forecasts }) {
  const current = rows.filter(row => (row.period_month || row.happened_on).slice(0, 7) === month);
  const totals = { income: 0, expense: 0 };
  const spending = new Map();
  const categoryNames = new Map(categories.map(category => [category.id, category.name]));
  for (const row of current) {
    if (!Object.hasOwn(totals, row.kind)) continue;
    const cents = Math.round(Number(row.amount) * 100);
    if (!Number.isSafeInteger(cents)) continue;
    totals[row.kind] += cents;
    if (row.kind === 'expense') {
      const category = categoryNames.get(row.category_id) || 'Sem categoria';
      spending.set(category, (spending.get(category) || 0) + cents);
    }
  }
  const largest = [...spending.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  return {
    count: current.length,
    income: totals.income,
    expense: totals.expense,
    balance: totals.income - totals.expense,
    largest,
    forecast: forecasts.find(entry => entry.period === month) ?? null,
  };
}

function terms(text) {
  return new Set((text ?? '').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().match(/\p{L}{3,}/gu) ?? []);
}

export function learnCategory(description, rows, categories) {
  const words = terms(description);
  if (!words.size) return null;
  const eligible = new Map(categories.filter(item => item.kind !== 'income').map(item => [item.id, item.name]));
  const scores = new Map();
  for (const row of rows) {
    if (row.kind !== 'expense' || !eligible.has(row.category_id)) continue;
    const previous = terms(row.description);
    const shared = [...words].filter(term => previous.has(term)).length;
    if (!shared) continue;
    const similarity = shared / (words.size + previous.size - shared);
    const best = scores.get(row.category_id) ?? 0;
    scores.set(row.category_id, Math.max(similarity, best));
  }
  const [first, second] = [...scores].sort((a, b) => b[1] - a[1]);
  if (!first || first[1] < 0.66 || first[1] - (second?.[1] ?? 0) < 0.2) return null;
  return eligible.get(first[0]);
}
