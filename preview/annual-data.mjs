const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function calendar(year, values) {
  const shortYear = String(year).slice(-2);
  return months.map((month, index) => ({
    month: month + '/' + shortYear,
    period: year + '-' + String(index + 1).padStart(2, '0'),
    ...values,
  }));
}

function cents(value) {
  if (value == null || value === '') return null;
  const rounded = Math.round(Number(value) * 100);
  return Number.isSafeInteger(rounded) ? rounded : null;
}

export function annualActual(year, transactions, categories) {
  const months = calendar(year, { income: 0, expense: 0, balance: 0, count: 0 });
  const byPeriod = new Map(months.map(month => [month.period, month]));
  const names = new Map(categories.map(category => [category.id, category.name]));
  const expenses = new Map();
  const totals = { income: 0, expense: 0, balance: 0, count: 0 };

  for (const transaction of transactions) {
    const period = (transaction.period_month || transaction.happened_on)?.slice(0, 7);
    const month = byPeriod.get(period);
    const amount = cents(transaction.amount);
    const kind = transaction.kind;
    if (!month || (kind !== 'income' && kind !== 'expense') || amount === null) continue;

    month[kind] += amount;
    month.balance = month.income - month.expense;
    month.count++;
    totals[kind] += amount;
    totals.count++;
    if (kind === 'expense') {
      const category = names.get(transaction.category_id) ?? 'Sem categoria';
      expenses.set(category, (expenses.get(category) ?? 0) + amount);
    }
  }

  totals.balance = totals.income - totals.expense;
  const ranked = [...expenses].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  return { months, totals, categories: ranked };
}

export function annualProjection(year, forecasts) {
  const byPeriod = new Map(forecasts.map(row => [row.period, row]));
  const months = calendar(year, {}).map(month => {
    const row = byPeriod.get(month.period);
    const income = cents(row?.income);
    const reserve = cents(row?.reserve);
    const balance = cents(row?.available);
    const hasExpense = cents(row?.expense);
    const expense = hasExpense ?? (income !== null && reserve !== null && balance !== null
      ? income - reserve - balance : null);
    return { ...month, income, expense, reserve, balance };
  });

  const fields = ['income', 'expense', 'reserve', 'balance'];
  const totals = Object.fromEntries(fields.map(field => {
    const known = months.map(month => month[field]).filter(value => value !== null);
    return [field, {
      value: known.length ? known.reduce((sum, value) => sum + value, 0) : null,
      months: known.length,
    }];
  }));
  const coverage = months.filter(month => fields.some(field => month[field] !== null)).length;
  return { months, totals, coverage };
}

export async function readAnnualTransactions(year, loadPage) {
  const start = year + '-01-01';
  const end = Number(year) + 1 + '-01-01';
  const filters = [
    [['period_month', 'gte.' + start], ['period_month', 'lt.' + end]],
    [['period_month', 'is.null'], ['happened_on', 'gte.' + start], ['happened_on', 'lt.' + end]],
  ];
  const limit = 500;

  const parts = await Promise.all(filters.map(async filter => {
    const transactions = [];
    let after;
    while (true) {
      const query = new URLSearchParams([
        ['select', 'id,period_month,happened_on,kind,amount,category_id'],
        ['order', 'id.asc'],
        ['limit', String(limit)],
        ...filter,
      ]);
      if (after) query.append('id', 'gt.' + after);
      const page = await loadPage(query);
      transactions.push(...page);
      if (page.length < limit) return transactions;
      after = page.at(-1).id;
    }
  }));
  return parts.flat();
}
