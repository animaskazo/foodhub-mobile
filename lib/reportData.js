// Cálculos de la vista Reportes (puros: se prueban con node --test, tests/reports.test.mjs).
// Mismos criterios que el Resumen de la app (ventas = pedidos no cancelados ni
// reembolsados) y que la página Reportes de la web (más vendidos, hora pico, turnos).
import { isRevenueOrderStatus } from './orderStatus.js';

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
