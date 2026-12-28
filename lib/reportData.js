// Cálculos de la vista Reportes (puros: se prueban con node --test, tests/reports.test.mjs).
// Mismos criterios que el Resumen de la app (ventas = pedidos no cancelados ni
// reembolsados) y que la página Reportes de la web (más vendidos, hora pico, turnos).
import { isRevenueOrderStatus } from './orderStatus.js';
import { summarizeDiscounts } from './discountReport.js';

const pad = n => String(n).padStart(2, '0');
const dayKeyOf = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const inRange = (order, startMs, endMs) => {
  const at = Date.parse(order.created_at);
  return at >= startMs && at < endMs;
};

// Totales del período y comparación con el período anterior (mismo largo).
export function summarizeReport(orders, bounds) {
  const start = Date.parse(bounds.start);
  const end = Date.parse(bounds.end);
  const previousStart = Date.parse(bounds.previousStart);
  const current = (orders || []).filter(order => inRange(order, start, end));
  const counted = current.filter(order => isRevenueOrderStatus(order.status));
  const revenue = counted.reduce((sum, order) => sum + (Number(order.total) || 0), 0);
  const previous = (orders || []).filter(order => inRange(order, previousStart, start) && isRevenueOrderStatus(order.status))
    .reduce((sum, order) => sum + (Number(order.total) || 0), 0);
  const cancelled = current.filter(order => order.status === 'cancelled').length;
  return {
    revenue,
    count: counted.length,
    ticket: counted.length ? revenue / counted.length : 0,
    previous,
    change: previous > 0 ? (revenue - previous) / previous : null,
    cancelled,
    cancelRate: current.length ? cancelled / current.length : 0,
    totalOrders: current.length,
  };
}

// Productos más vendidos por cantidad. Los componentes de un combo (parent_item_id)
// ya van en el precio del combo y se omiten; los montos libres se agrupan en una fila.
export const MIN_TOP_PRODUCT_PRICE = 1000;
export function topProducts(orders, limit = 5) {
  const map = {};
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    (order.order_items || []).filter(item => !item.parent_item_id).forEach(item => {
      if (Number(item.unit_price || 0) < MIN_TOP_PRODUCT_PRICE) return;
      const name = item.item_type === 'custom' ? 'Montos libres' : (item.product_name || 'Sin nombre');
      if (!map[name]) map[name] = { name, qty: 0, revenue: 0, productId: item.product_id || null };
      map[name].qty += Number(item.quantity || 1);
      map[name].revenue += Number(item.unit_price || 0) * Number(item.quantity || 1);
    });
  });
  return Object.values(map).sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, limit);
}

// Pedidos por hora del día. Devuelve solo la franja con actividad (con una hora de
// margen a cada lado) para que las barras se lean bien en el teléfono.
export function salesByHour(orders) {
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0, revenue: 0 }));
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    const slot = hours[new Date(order.created_at).getHours()];
    slot.count += 1;
    slot.revenue += Number(order.total) || 0;
  });
  const active = hours.filter(slot => slot.count > 0);
  if (!active.length) return { hours: [], peak: null };
  const first = Math.max(0, active[0].hour - 1);
  const last = Math.min(23, active[active.length - 1].hour + 1);
  const peak = active.reduce((best, slot) => (slot.count > best.count ? slot : best), active[0]);
  return { hours: hours.slice(first, last + 1), peak };
}

// Ventas por día (hasta 31 días) o por semana (períodos largos), para el gráfico de barras.
export function salesByDay(orders, range) {
  const start = new Date(`${range.start}T00:00:00`);
  const end = new Date(`${range.end}T00:00:00`);
  const days = Math.round((end - start) / 86400000) + 1;
  const weekly = days > 31;
  const buckets = [];
  for (let date = new Date(start); date <= end; date.setDate(date.getDate() + (weekly ? 7 : 1))) {
    buckets.push({ key: dayKeyOf(date), date: new Date(date), revenue: 0, count: 0 });
  }
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    const at = new Date(order.created_at);
    if (at < start || at >= new Date(end.getTime() + 86400000)) return;
    const index = weekly ? Math.floor((at - start) / (7 * 86400000)) : buckets.findIndex(bucket => bucket.key === dayKeyOf(at));
    const bucket = buckets[Math.min(index, buckets.length - 1)];
    if (!bucket) return;
    bucket.revenue += Number(order.total) || 0;
    bucket.count += 1;
  });
  const best = buckets.reduce((top, bucket) => (bucket.revenue > (top?.revenue || 0) ? bucket : top), null);
  return { buckets, weekly, best };
}

// Turnos de caja: ventas en la ventana del turno, efectivo esperado (fondo + efectivo
// cobrado) y diferencia contra lo declarado al cerrar. Igual que la web.
export const methodBucket = method => {
  const m = String(method || '').toLowerCase();
  if (m.includes('cash') || m === 'efectivo') return 'cash';
  if (m.includes('card') || m === 'tarjeta' || m.includes('debito') || m.includes('credito')) return 'card';
  if (m.includes('transfer') || m === 'transferencia') return 'transfer';
  if (m.includes('online') || m === 'klap' || m === 'webpay' || m === 'gateway') return 'online';
  return 'other';
};

export function shiftRows(shifts, orders, now = Date.now()) {
  return (shifts || []).map(shift => {
    const start = Date.parse(shift.start_time);
    const end = shift.end_time ? Date.parse(shift.end_time) : now;
    const inWindow = (orders || []).filter(order => {
      const at = Date.parse(order.created_at);
      return at >= start && at <= end && isRevenueOrderStatus(order.status);
    });
    const methods = { cash: 0, card: 0, transfer: 0, online: 0, other: 0 };
    let computed = 0;
    inWindow.forEach(order => {
      computed += Number(order.total || 0);
      (order.payments || []).filter(payment => payment.status === 'paid').forEach(payment => {
        methods[methodBucket(payment.method)] += Number(payment.amount || 0);
      });
    });
    const declared = shift.reported_balance != null ? Number(shift.reported_balance)
      : shift.ending_balance != null ? Number(shift.ending_balance) : null;
    const expectedCash = Number(shift.starting_balance || 0) + methods.cash;
    const open = !shift.end_time || shift.status !== 'closed';
    return {
      id: shift.id,
      start: shift.start_time,
      end: shift.end_time,
      open,
      orderCount: inWindow.length,
      total: Number(shift.total_sales) || computed,
      starting: Number(shift.starting_balance || 0),
      methods,
      expectedCash,
      declared,
      diff: !open && declared != null ? declared - expectedCash : null,
    };
  });
}

// Estado del cuadre en palabras: el número solo no dice si es bueno o malo.
export function cashStatus(diff) {
  if (diff == null) return { tone: 'neutral', label: 'Sin cuadre' };
  const rounded = Math.round(diff);
  if (rounded === 0) return { tone: 'ok', label: 'Cuadrada' };
  return rounded < 0 ? { tone: 'short', label: 'Faltante' } : { tone: 'over', label: 'Sobrante' };
}

// ── Período ────────────────────────────────────────────────────────────────

// Separa los pedidos cargados (período + anterior) en los dos períodos.
export function splitPeriod(orders, bounds) {
  const start = Date.parse(bounds.start);
  const end = Date.parse(bounds.end);
  const previousStart = Date.parse(bounds.previousStart);
  const current = [];
  const previous = [];
  (orders || []).forEach(order => {
    const at = Date.parse(order.created_at);
    if (at >= start && at < end) current.push(order);
    else if (at >= previousStart && at < start) previous.push(order);
  });
  return { current, previous };
}

// Cómo se llama el período anterior en la comparación ("vs semana anterior").
export function previousLabel(range) {
  if (range?.days === 1) return 'vs ayer';
  if (range?.days === 7) return 'vs semana anterior';
  return 'vs período anterior';
}

// ── Ventas ─────────────────────────────────────────────────────────────────

// Conversión de la tienda online: pedidos online (no cancelados) sobre visitas.
export function onlineConversion(orders, visits) {
  const online = (orders || []).filter(order => order.order_type === 'online' && isRevenueOrderStatus(order.status)).length;
  const count = Number(visits) || 0;
  return { online, visits: count, rate: count > 0 ? online / count : null };
}

// ── Operación ──────────────────────────────────────────────────────────────

const MAX_STEP_MINUTES = 180;

// Promedio en minutos entre dos marcas de tiempo; descarta nulos, negativos y más de 3 h.
export function averageMinutes(orders, fromField, toField, accept = () => true) {
  const values = [];
  (orders || []).forEach(order => {
    if (!order[fromField] || !order[toField] || !accept(order)) return;
    const minutes = (Date.parse(order[toField]) - Date.parse(order[fromField])) / 60000;
    if (Number.isFinite(minutes) && minutes >= 0 && minutes <= MAX_STEP_MINUTES) values.push(minutes);
  });
  return values.length ? { minutes: values.reduce((sum, value) => sum + value, 0) / values.length, count: values.length } : null;
}

export const kitchenTime = orders => averageMinutes(orders, 'confirmed_at', 'ready_at');
export const deliveryTime = (orders, classify) => averageMinutes(orders, 'ready_at', 'delivered_at', order => classify(order) === 'delivery');

// Cancelaciones del período y sus motivos agrupados.
export function cancellations(orders) {
  const list = orders || [];
  const cancelled = list.filter(order => order.status === 'cancelled');
  const reasons = {};
  cancelled.forEach(order => {
    const reason = String(order.cancellation_reason || '').trim() || 'Sin motivo';
    reasons[reason] = (reasons[reason] || 0) + 1;
  });
  return {
    count: cancelled.length,
    rate: list.length ? cancelled.length / list.length : 0,
    reasons: Object.entries(reasons).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
  };
}

// Insumos activos en o bajo su mínimo. danger: sin stock.
export function lowStockItems(items) {
  return (items || [])
    .filter(item => item.is_active !== false && item.low_stock_threshold != null && Number(item.stock_quantity) <= Number(item.low_stock_threshold))
    .map(item => {
      const stock = Number(item.stock_quantity) || 0;
      const threshold = Number(item.low_stock_threshold) || 0;
      return { id: item.id, name: item.name, unit: item.unit || 'unit', stock, threshold, tone: stock <= 0 ? 'danger' : 'warning' };
    })
    .sort((a, b) => (a.threshold ? a.stock / a.threshold : 0) - (b.threshold ? b.stock / b.threshold : 0));
}

// ── Clientes ───────────────────────────────────────────────────────────────

// Teléfono comparable: solo dígitos, y los últimos 9 (formato móvil chileno) si hay más.
export function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 8) return '';
  return digits.length > 9 ? digits.slice(-9) : digits;
}

// Identidad del cliente de un pedido: customer_id o, si no hay, su teléfono normalizado.
export function customerIdentity(order) {
  if (order?.customer_id) return `id:${order.customer_id}`;
  const phone = normalizePhone(order?.customer_phone);
  return phone ? `tel:${phone}` : null;
}

// ── Ganancia ───────────────────────────────────────────────────────────────
// Mismo criterio que la web (foodhub-pos: ReportsView + expenseService): ganancia =
// ventas − gastos. No se resta además el costo de los productos: las compras de insumos
// ya se registran como gastos variables. Fijo = is_recurring; variable = el resto.

const isoDay = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const daysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
const daysBetween = (fromISO, toISO) => Math.round((Date.parse(`${toISO}T12:00:00`) - Date.parse(`${fromISO}T12:00:00`)) / 86400000) + 1;

// Igual que la web: cada gasto recurrente mensual genera una instancia por mes (el mismo día,
// o el último del mes) entre su inicio y recurrence_end, dentro del rango.
export function expandRecurringExpenses(rows, fromISO, toISO) {
  const from = new Date(`${fromISO}T12:00:00`);
  const to = new Date(`${toISO}T12:00:00`);
  const out = [];
  for (const row of rows || []) {
    if (!row.is_recurring) {
      if (row.expense_date >= fromISO && row.expense_date <= toISO) out.push({ ...row, _virtual: false, _isFixed: false });
      continue;
    }
    const startDay = Number(row.expense_date.split('-')[2]);
    const endISO = row.recurrence_end || toISO;
    const cursor = new Date(from.getFullYear(), from.getMonth(), 1);
    const endCursor = new Date(to.getFullYear(), to.getMonth(), 1);
    while (cursor <= endCursor) {
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      const monthStartISO = `${y}-${pad(m + 1)}-01`;
      const monthEndISO = `${y}-${pad(m + 1)}-${pad(daysInMonth(y, m))}`;
      if (`${y}-${pad(m + 1)}` >= row.expense_date.slice(0, 7) && monthEndISO >= fromISO && monthStartISO <= endISO) {
        const occISO = `${y}-${pad(m + 1)}-${pad(Math.min(startDay, daysInMonth(y, m)))}`;
        if (occISO >= fromISO && occISO <= toISO && occISO >= row.expense_date && occISO <= endISO) {
          out.push({ ...row, expense_date: occISO, _virtual: occISO !== row.expense_date, _occurrenceOf: row.id, _isFixed: true });
        }
      }
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }
  return out.sort((a, b) => (a.expense_date < b.expense_date ? 1 : -1));
}

/**
 * Gastos que corresponden a un período cualquiera (no solo meses completos).
 * - Puntuales: los que tienen fecha dentro del período, completos.
 * - Recurrentes mensuales: por cada mes que toca el período (desde el mes en que parte la
 *   serie y hasta recurrence_end), monto × días del período en ese mes / días del mes.
 *   Un mes completo cuenta el monto entero; "7 días" cuenta 7/30 del arriendo, no $0 ni todo.
 */
export function periodExpenses(rows, range) {
  const out = [];
  for (const row of rows || []) {
    const amount = Number(row.amount) || 0;
    if (!row.is_recurring) {
      if (row.expense_date >= range.start && row.expense_date <= range.end) out.push({ ...row, amount });
      continue;
    }
    const seriesMonth = row.expense_date.slice(0, 7);
    const from = new Date(`${range.start}T12:00:00`);
    const cursor = new Date(from.getFullYear(), from.getMonth(), 1);
    while (isoDay(cursor) <= range.end) {
      const y = cursor.getFullYear();
      const m = cursor.getMonth();
      const total = daysInMonth(y, m);
      const monthStart = `${y}-${pad(m + 1)}-01`;
      const monthEnd = `${y}-${pad(m + 1)}-${pad(total)}`;
      const first = range.start > monthStart ? range.start : monthStart;
      let last = range.end < monthEnd ? range.end : monthEnd;
      if (row.recurrence_end && row.recurrence_end < last) last = row.recurrence_end;
      if (`${y}-${pad(m + 1)}` >= seriesMonth && first <= last) {
        out.push({ ...row, amount: amount * daysBetween(first, last) / total, _month: `${y}-${pad(m + 1)}`, _isFixed: true });
      }
      cursor.setMonth(cursor.getMonth() + 1);
    }
  }
  return out;
}

// Igual que la web: totales fijo/variable y por categoría (mayor a menor).
export function summarizeExpenses(rows) {
  let total = 0;
  let fixed = 0;
  let variable = 0;
  const byCategory = {};
  for (const row of rows || []) {
    const amount = Number(row.amount || 0);
    total += amount;
    if (row.is_recurring) fixed += amount;
    else variable += amount;
    const key = row.category_id || 'sin-categoria';
    if (!byCategory[key]) {
      byCategory[key] = {
        categoryId: row.category_id || null,
        name: row.expense_categories?.name || 'Sin categoría',
        type: row.expense_categories?.type || 'variable',
        color: row.expense_categories?.color || '#6b7280',
        total: 0,
        count: 0,
      };
    }
    byCategory[key].total += amount;
    byCategory[key].count += 1;
  }
  return { total, fixed, variable, count: (rows || []).length, byCategory: Object.values(byCategory).sort((a, b) => b.total - a.total) };
}

// Ganancia y margen sobre las ventas.
export function profitOf(revenue, expensesTotal) {
  const profit = (Number(revenue) || 0) - (Number(expensesTotal) || 0);
  return { profit, margin: revenue > 0 ? profit / revenue : null };
}

// Descuentos de los pedidos que cuentan como venta: ofertas de productos + cupones.
export function discountsOf(orders) {
  return summarizeDiscounts((orders || []).filter(order => isRevenueOrderStatus(order.status)));
}

const median = values => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/**
 * Margen vs popularidad con products.cost_price. Margen = (precio − costo) / precio, con el
 * precio cobrado en el pedido. Cruza margen y unidades contra la mediana de los productos
 * con costo: Estrellas (vende y deja margen), Subir precio (vende, margen bajo),
 * Promocionar (margen, vende poco) y Revisar (ni lo uno ni lo otro).
 */
export function productMargins(orders, costs) {
  const costById = new Map((costs || []).filter(row => Number(row.cost_price) > 0).map(row => [row.id, Number(row.cost_price)]));
  const products = {};
  let soldRevenue = 0;
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    (order.order_items || []).forEach(item => {
      if (item.parent_item_id || item.item_type === 'custom' || !item.product_id) return;
      const qty = Number(item.quantity) || 1;
      const revenue = (Number(item.unit_price) || 0) * qty;
      soldRevenue += revenue;
      const key = item.product_id;
      if (!products[key]) products[key] = { id: key, name: item.product_name || 'Sin nombre', units: 0, revenue: 0, cost: costById.get(key) ?? null };
      products[key].units += qty;
      products[key].revenue += revenue;
    });
  });
  const list = Object.values(products);
  const withCost = list.filter(product => product.cost != null && product.revenue > 0).map(product => {
    const profit = product.revenue - product.cost * product.units;
    return { ...product, profit, margin: profit / product.revenue };
  });
  const coveredRevenue = withCost.reduce((sum, product) => sum + product.revenue, 0);
  const unitsMedian = median(withCost.map(product => product.units));
  const marginMedian = median(withCost.map(product => product.margin));
  const groups = { stars: [], raise: [], promote: [], review: [] };
  withCost.forEach(product => {
    const popular = product.units >= unitsMedian;
    const strong = product.margin >= marginMedian;
    groups[popular ? (strong ? 'stars' : 'raise') : (strong ? 'promote' : 'review')].push(product);
  });
  Object.values(groups).forEach(group => group.sort((a, b) => b.profit - a.profit));
  return {
    coverage: soldRevenue > 0 ? coveredRevenue / soldRevenue : 0,
    missing: list.filter(product => product.cost == null).length,
    groups,
    topProfit: [...withCost].sort((a, b) => b.profit - a.profit).slice(0, 3),
  };
}

// "Camila Rojas" → "Camila R."; un solo nombre queda igual.
export function abbreviateName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Cliente';
  const first = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  return parts.length > 1 ? `${first} ${parts[1].charAt(0).toUpperCase()}.` : first;
}

// "hoy", "ayer" o "hace 5 días" (días de calendario).
export function daysAgoPhrase(iso, now = new Date()) {
  const date = new Date(iso);
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(date.getFullYear(), date.getMonth(), date.getDate())) / 86400000);
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  return `hace ${days} días`;
}

function groupCustomers(orders) {
  const map = new Map();
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    const key = customerIdentity(order);
    if (!key) return;
    const row = map.get(key) || { key, name: '', orders: 0, total: 0, last: null, firstAt: null };
    row.orders += 1;
    row.total += Number(order.total) || 0;
    if (!row.last || order.created_at > row.last) { row.last = order.created_at; if (order.customer_name) row.name = order.customer_name; }
    if (!row.name && order.customer_name) row.name = order.customer_name;
    if (!row.firstAt || order.created_at < row.firstAt) row.firstAt = order.created_at;
    map.set(key, row);
  });
  return [...map.values()];
}

/**
 * Clientes del período. Solo cuentan pedidos con customer_id o teléfono (la venta de
 * mostrador sin datos no se puede seguir). Un cliente "vuelve" si hizo más de un pedido en
 * el período o si ya había comprado antes de que empezara (history: pedidos anteriores).
 */
export function customerStats(orders, history, startISO) {
  const counted = (orders || []).filter(order => isRevenueOrderStatus(order.status));
  const identified = counted.filter(order => customerIdentity(order));
  const start = Date.parse(startISO);
  const before = new Set((history || []).filter(row => Date.parse(row.created_at) < start && isRevenueOrderStatus(row.status || 'delivered'))
    .map(customerIdentity).filter(Boolean));
  const customers = groupCustomers(counted).map(row => ({ ...row, returning: row.orders > 1 || before.has(row.key) }));
  const revenue = customers.reduce((sum, row) => sum + row.total, 0);
  const returning = customers.filter(row => row.returning);
  const fresh = customers.filter(row => !row.returning);
  const share = list => (revenue > 0 ? list.reduce((sum, row) => sum + row.total, 0) / revenue : 0);
  return {
    coverage: counted.length ? identified.length / counted.length : 0,
    unique: customers.length,
    returningRate: customers.length ? returning.length / customers.length : null,
    averageSpend: customers.length ? revenue / customers.length : 0,
    fresh: { count: fresh.length, share: share(fresh) },
    returning: { count: returning.length, share: share(returning) },
    top: [...customers].sort((a, b) => b.total - a.total || b.orders - a.orders).slice(0, 3),
  };
}

// Reseñas del período: promedio, distribución 5→1 y la última de 1–2 estrellas.
export function reviewSummary(reviews) {
  const list = (reviews || []).filter(review => review.rating >= 1 && review.rating <= 5);
  const distribution = [5, 4, 3, 2, 1].map(stars => ({ stars, count: list.filter(review => review.rating === stars).length }));
  const low = [...list].filter(review => review.rating <= 2).sort((a, b) => (a.submitted_at < b.submitted_at ? 1 : -1))[0] || null;
  return {
    total: list.length,
    average: list.length ? list.reduce((sum, review) => sum + review.rating, 0) / list.length : null,
    distribution,
    low,
  };
}
