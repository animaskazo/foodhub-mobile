// Gastos: lógica pura (sin Supabase) para la sección Gastos. Misma regla que la web
// (foodHub-POS/src/services/expenseService.js): fijo = gasto recurrente mensual
// (is_recurring), variable = gasto puntual. Los recurrentes se expanden en cada mes.

const pad = n => String(n).padStart(2, '0');
export const isoDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const lastDay = (year, month) => new Date(year, month + 1, 0).getDate();

export const EXPENSE_KINDS = [
  { key: 'all', label: 'Todos' },
  { key: 'fixed', label: 'Fijos' },
  { key: 'variable', label: 'Variables' },
];

export const PAYMENT_METHODS = [
  { key: 'cash', label: 'Efectivo' },
  { key: 'card', label: 'Tarjeta' },
  { key: 'transfer', label: 'Transferencia' },
];

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const monthLabel = key => {
  const [year, month] = String(key).split('-').map(Number);
  return `${MONTHS[month - 1] || ''} ${year}`;
};

// Ventana de la lista: los últimos `months` meses hasta fin del mes actual.
export function monthWindow(now = new Date(), months = 12) {
  const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
  const end = new Date(now.getFullYear(), now.getMonth(), lastDay(now.getFullYear(), now.getMonth()));
  return { from: isoDate(start), to: isoDate(end) };
}

/**
 * Expande los gastos recurrentes mensuales en una ocurrencia por mes (el mismo día,
 * o el último del mes si no existe) entre su inicio y recurrence_end, dentro de [from, to].
 * Las ocurrencias distintas a la original llevan virtual: true y occurrenceOf: id madre.
 */
export function expandRecurring(rows, from, to) {
  const out = [];
  for (const row of rows || []) {
    if (!row?.expense_date) continue;
    if (!row.is_recurring) {
      if (row.expense_date >= from && row.expense_date <= to) out.push({ ...row, virtual: false, fixed: false });
      continue;
    }
    const [startYear, startMonth, startDay] = row.expense_date.split('-').map(Number);
    const end = row.recurrence_end && row.recurrence_end < to ? row.recurrence_end : to;
    const [fromYear, fromMonth] = from.split('-').map(Number);
    let year = Math.max(startYear * 12 + startMonth - 1, fromYear * 12 + fromMonth - 1);
    const [endYear, endMonth] = end.split('-').map(Number);
    const last = endYear * 12 + endMonth - 1;
    for (; year <= last; year += 1) {
      const y = Math.floor(year / 12);
      const m = year % 12;
      const date = `${y}-${pad(m + 1)}-${pad(Math.min(startDay, lastDay(y, m)))}`;
      if (date < from || date > end || date < row.expense_date) continue;
      out.push({ ...row, expense_date: date, virtual: date !== row.expense_date, occurrenceOf: row.id, fixed: true });
    }
  }
  return out.sort((a, b) => (a.expense_date < b.expense_date ? 1 : a.expense_date > b.expense_date ? -1 : 0));
}

export const matchesKind = (row, kind) => kind === 'fixed' ? !!row.is_recurring : kind === 'variable' ? !row.is_recurring : true;

export function totalsOf(rows) {
  let total = 0;
  let fixed = 0;
  let variable = 0;
  for (const row of rows || []) {
    const amount = Number(row.amount) || 0;
    total += amount;
    if (row.is_recurring) fixed += amount;
    else variable += amount;
  }
  return { total, fixed, variable, count: (rows || []).length };
}

// Lista por mes (más reciente primero), con totales del mes para el tipo elegido.
export function groupByMonth(rows, kind = 'all') {
  const months = new Map();
  for (const row of rows || []) {
    if (!matchesKind(row, kind)) continue;
    const key = row.expense_date.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(row);
  }
  return [...months.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, items]) => ({ key, label: monthLabel(key), items, ...totalsOf(items) }));
}

// Resumen del mes actual y cambio contra el mes anterior.
export function monthSummary(rows, now = new Date()) {
  const current = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const before = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previous = `${before.getFullYear()}-${pad(before.getMonth() + 1)}`;
  const thisMonth = totalsOf((rows || []).filter(row => row.expense_date.startsWith(current)));
  const lastMonth = totalsOf((rows || []).filter(row => row.expense_date.startsWith(previous)));
  return { ...thisMonth, label: monthLabel(current), previous: lastMonth.total, change: lastMonth.total > 0 ? (thisMonth.total - lastMonth.total) / lastMonth.total : null };
}

const normalize = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Categoría sugerida por la IA (por nombre); si no existe, "Otros".
export function matchCategory(categories, name) {
  const list = categories || [];
  const target = normalize(name);
  return list.find(category => normalize(category.name) === target)
    || list.find(category => target && normalize(category.name).includes(target))
    || list.find(category => normalize(category.name) === 'otros')
    || null;
}

export const emptyExpenseDraft = (today = new Date()) => ({
  amount: '', description: '', supplier: '', categoryId: null, date: isoDate(today),
  recurring: false, paymentMethod: null, receiptUrl: null,
});

export const draftFromExpense = row => ({
  amount: row.amount != null ? String(Math.round(Number(row.amount) || 0)) : '',
  description: row.description || '',
  supplier: row.supplier || '',
  categoryId: row.category_id || null,
  date: row.expense_date,
  recurring: !!row.is_recurring,
  paymentMethod: row.payment_method || null,
  receiptUrl: row.receipt_url || null,
});

const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(new Date(`${value}T12:00:00`).getTime());

// Completa el borrador con lo que leyó la IA de la boleta, sin pisar lo que el usuario ya escribió.
export function applyReceiptReading(draft, reading, categories) {
  if (!reading) return draft;
  const next = { ...draft };
  if (!next.amount && Number(reading.amount) > 0) next.amount = String(Math.round(Number(reading.amount)));
  if (!next.description && reading.detail) next.description = String(reading.detail).slice(0, 200);
  if (!next.supplier && reading.business_name) next.supplier = String(reading.business_name).slice(0, 120);
  if (validDate(reading.date)) next.date = reading.date;
  if (!next.categoryId) next.categoryId = matchCategory(categories, reading.suggested_category)?.id || null;
  if (reading.suggested_type === 'fijo') next.recurring = true;
  return next;
}

export function validateExpenseDraft(draft) {
  if (!(Number(draft.amount) > 0)) return 'Ingresa el monto del gasto.';
  if (!validDate(draft.date)) return 'Revisa la fecha del gasto.';
  if (!String(draft.description || '').trim() && !String(draft.supplier || '').trim()) return 'Escribe una descripción o el proveedor.';
  return '';
}

export const expensePayload = draft => ({
  amount: Math.round(Number(draft.amount) || 0),
  expense_date: draft.date,
  description: String(draft.description || '').trim(),
  supplier: String(draft.supplier || '').trim() || null,
  category_id: draft.categoryId || null,
  is_recurring: !!draft.recurring,
  payment_method: draft.paymentMethod || null,
  receipt_url: draft.receiptUrl || null,
  receipt_type: draft.receiptUrl ? 'image' : null,
});

export const shiftIsoDate = (value, days) => {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return isoDate(date);
};
