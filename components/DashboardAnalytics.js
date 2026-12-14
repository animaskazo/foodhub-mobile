import { isRevenueOrderStatus } from '../lib/orderStatus';
import { localDate, shiftDate } from '../lib/dateRange';

const CHANNEL_LABELS = { pickup: 'Retiro', delivery: 'Delivery', local: 'Local', other: 'Otros' };

export function classifyOrderChannel(order) {
  const deliveryType = String(order.delivery_type || '').trim().toLowerCase();
  const orderType = String(order.order_type || '').trim().toLowerCase();
  const values = [deliveryType, orderType];

  if (values.some(value => ['delivery', 'dispatch', 'despacho', 'shipping'].includes(value))) {
    return 'delivery';
  }
  if (values.some(value => ['pickup', 'pick_up', 'takeaway', 'take_away', 'retiro', 'retira'].includes(value))) {
    return 'pickup';
  }
  if (values.some(value => ['local', 'in_store', 'dine_in', 'dine-in', 'table', 'pos'].includes(value))) {
    return 'local';
  }
  return 'other';
}

export function summarizeChannels(orders) {
  const values = Object.fromEntries(Object.keys(CHANNEL_LABELS).map(key => [key, { key, revenue: 0, count: 0 }]));
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    const channel = values[classifyOrderChannel(order)];
    channel.revenue += Number(order.total) || 0;
    channel.count += 1;
  });

  const totalRevenue = Object.values(values).reduce((sum, channel) => sum + channel.revenue, 0);
  return Object.values(values)
    .filter(channel => channel.count > 0)
    .map(channel => ({
      ...channel,
      label: CHANNEL_LABELS[channel.key],
      percent: totalRevenue ? Math.round((channel.revenue / totalRevenue) * 100) : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

/** Agrega a cada fila los ingresos del período anterior (misma clave) para calcular la variación. */
export function withPreviousRevenue(items, previousItems) {
  const previous = new Map((previousItems || []).map(item => [item.key, item.revenue]));
  return (items || []).map(item => ({ ...item, previousRevenue: previous.get(item.key) || 0 }));
}

/** Ventas por hora del día (0–23) en hora local del dispositivo. */
export function summarizeHours(orders) {
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, revenue: 0, count: 0 }));
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    const created = new Date(order.created_at);
    if (Number.isNaN(created.getTime())) return;
    const bucket = hours[created.getHours()];
    bucket.revenue += Number(order.total) || 0;
    bucket.count += 1;
  });
  const active = hours.filter(hour => hour.count > 0);
  if (!active.length) return { hours: [], peak: null };
  // Recorta al horario con ventas, con un mínimo de 8 horas para que las barras no queden gigantes.
  let first = active[0].hour;
  let last = active[active.length - 1].hour;
  while (last - first + 1 < 8) {
    if (first > 0) first -= 1;
    if (last - first + 1 < 8 && last < 23) last += 1;
  }
  const peak = active.reduce((best, hour) => hour.revenue > best.revenue ? hour : best, active[0]);
  return { hours: hours.slice(first, last + 1), peak };
}

export function summarizeDailySales(orders, dateKeys) {
  const totals = Object.fromEntries(dateKeys.map(key => [key, 0]));
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    const created = new Date(order.created_at);
    const key = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`;
    if (Object.prototype.hasOwnProperty.call(totals, key)) totals[key] += Number(order.total) || 0;
  });
  return dateKeys.map(key => ({ key, revenue: totals[key] }));
}

/**
 * Ventas del período elegido, agrupadas para caber en `maxPoints` puntos:
 * por día si alcanza; si no, por semanas (o múltiplos de semana). Los grupos se arman desde el
 * último día hacia atrás, así el tramo más reciente siempre está completo.
 */
export function summarizeSalesSeries(orders, range, maxPoints) {
  const keys = [];
  for (let key = range.start; key <= range.end && keys.length < 400; key = shiftDate(key, 1)) keys.push(key);
  const daily = summarizeDailySales(orders, keys);
  let size = 1;
  if (keys.length > maxPoints) {
    const raw = Math.ceil(keys.length / maxPoints);
    size = raw <= 7 ? 7 : 7 * Math.ceil(keys.length / (maxPoints * 7));
  }
  const points = [];
  for (let last = daily.length - 1; last >= 0; last -= size) {
    const first = Math.max(0, last - size + 1);
    const revenue = daily.slice(first, last + 1).reduce((sum, day) => sum + day.revenue, 0);
    points.unshift({ key: daily[first].key, start: daily[first].key, end: daily[last].key, revenue });
  }
  return { points, size };
}

const shortDate = key => localDate(key).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '');
export const seriesPointLabel = point => point.start === point.end ? shortDate(point.start) : `${shortDate(point.start)} – ${shortDate(point.end)}`;
