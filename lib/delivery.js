// Repartidor propio: lógica pura (sin red) para poder testearla.
//
// Un miembro del equipo con rol driver ve solo los pedidos de delivery que reparte
// el local (no los de Uber Direct): los libres y los que tomó él. Toma uno
// (driver_id + picked_up_at) y lo marca entregado con una foto (delivery_photo_url).

const DELIVERY_TYPES = ['delivery', 'dispatch', 'despacho', 'shipping'];

export const isDeliveryOrder = order =>
  DELIVERY_TYPES.includes(String(order?.delivery_type || order?.order_type || '').trim().toLowerCase());

// Reparto propio: delivery que no va por Uber Direct.
export const isOwnDelivery = order =>
  isDeliveryOrder(order) && order?.delivery_provider !== 'uber_direct' && !order?.uber_delivery_id;

// El repartidor solo trabaja pedidos listos: antes están en cocina y después ya se entregaron.
export const canDeliver = order => isOwnDelivery(order) && order?.status === 'ready';

export const DELIVERY_PHOTO_FOLDER = 'deliveries';

export function deliveryPhotoPath(orderId) {
  const id = String(orderId || '').trim();
  if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error('Pedido no válido.');
  return `${DELIVERY_PHOTO_FOLDER}/${id}.jpg`;
}

// Lo que ve el repartidor: reparto propio listo, libre o tomado por él.
export const visibleToDriver = (order, driverId) =>
  canDeliver(order) && (!order?.driver_id || order.driver_id === driverId);

// Siguiente paso del repartidor en un pedido: tomarlo, entregarlo o nada.
export function driverStep(order, driverId) {
  if (!driverId || !canDeliver(order)) return null;
  if (!order.driver_id) return 'take';
  return order.driver_id === driverId ? 'deliver' : null;
}

// Columnas del repartidor: por entregar y lo que ya entregó él.
export const DRIVER_TABS = [{ key: 'ready', label: 'Listos' }, { key: 'delivered', label: 'Entregados' }];

export function driverTabOf(order, driverId) {
  if (!driverId) return null;
  if (visibleToDriver(order, driverId)) return 'ready';
  if (isOwnDelivery(order) && order?.status === 'delivered' && order.driver_id === driverId) return 'delivered';
  return null;
}

// Resumen del día del repartidor: entregas hechas hoy y lo que queda por repartir.
export function driverDaySummary(delivered = [], ready = [], driverId = null) {
  const own = ready.filter(order => canDeliver(order));
  const minutes = delivered
    .map(order => (Date.parse(order.delivered_at) - Date.parse(order.picked_up_at)) / 60000)
    .filter(value => Number.isFinite(value) && value >= 0);
  return {
    deliveredCount: delivered.length,
    deliveredTotal: delivered.reduce((sum, order) => sum + (Number(order.total) || 0), 0),
    waiting: own.filter(order => !order.driver_id).length,
    onTheWay: own.filter(order => driverId && order.driver_id === driverId).length,
    avgMinutes: minutes.length ? Math.round(minutes.reduce((a, b) => a + b, 0) / minutes.length) : null,
  };
}

// Privacidad, como en las apps de reparto: el repartidor ve el nombre con la
// inicial del apellido, nunca precios ni pagos, salvo lo que debe cobrar.
export function shortCustomerName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Cliente';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

const PAID = ['paid', 'completed'];
// Lo que falta pagar del pedido: lo cobra el repartidor al entregar.
export function amountToCollect(order) {
  const total = Number(order?.total) || 0;
  const paid = (order?.payments || [])
    .filter(payment => PAID.includes(payment.status))
    .reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  return Math.max(0, Math.round(total - paid));
}

// Productos sin precios, para revisar la bolsa al retirar.
export function driverItems(order) {
  return (order?.order_items || []).map((item, index) => ({
    key: String(index),
    qty: Number(item.quantity) || 0,
    name: item.product_name || 'Producto',
    detail: [
      ...(item.order_item_variants || []).map(variant => variant.variant_option_name),
      ...(item.order_item_ingredients || []).map(extra => extra.ingredient_name && `+ ${extra.ingredient_name}`),
    ].filter(Boolean).join(' · '),
  }));
}

// Secciones de la columna Listos: primero lo que ya lleva él, después lo libre.
// Los más antiguos arriba (llevan más tiempo esperando).
export function groupDriverReady(orders, driverId) {
  const byAge = (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at);
  const ready = orders.filter(order => canDeliver(order));
  return [
    { key: 'mine', title: 'En camino', data: ready.filter(order => driverId && order.driver_id === driverId).sort(byAge) },
    { key: 'free', title: 'Por tomar', data: ready.filter(order => !order.driver_id).sort(byAge) },
  ].filter(section => section.data.length)
    .map(section => ({ ...section, total: section.data.reduce((sum, order) => sum + (Number(order.total) || 0), 0) }));
}

// "Listo hace 12 min": cuánto lleva esperando el pedido (desde que quedó listo).
export const waitingLabel = (order, now = Date.now()) => elapsedLabel(order?.ready_at || order?.created_at, now);

// "hace 8 min" desde una fecha (p. ej. cuándo tomó el pedido).
export function elapsedLabel(iso, now = Date.now()) {
  const since = Date.parse(iso);
  if (!Number.isFinite(since)) return '';
  const minutes = Math.max(0, Math.floor((now - since) / 60000));
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  if (minutes < 1440) return `hace ${Math.floor(minutes / 60)} h`;
  const days = Math.floor(minutes / 1440);
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}

// Entregas de los últimos 7 días (hoy al final), para el gráfico del resumen.
const DAY_INITIALS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
export function weekDeliveries(deliveredAts = [], now = new Date()) {
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today); date.setDate(today.getDate() - (6 - index));
    return { date, label: DAY_INITIALS[date.getDay()], count: 0, today: index === 6 };
  });
  for (const iso of deliveredAts) {
    const at = new Date(iso);
    if (Number.isNaN(at.getTime())) continue;
    at.setHours(0, 0, 0, 0);
    const index = Math.round((at - days[0].date) / 86400000);
    if (index >= 0 && index < 7) days[index].count += 1;
  }
  return days;
}

// Número del pedido para el repartidor: solo el número ("online#0222" → "#0222"),
// porque para él todos son delivery y el prefijo del canal no aporta.
export function orderNumberLabel(order) {
  const raw = String(order?.order_number || '').trim();
  const digits = raw.match(/(\d+)\s*$/)?.[1];
  if (digits) return `#${digits}`;
  return raw || 'Pedido';
}
