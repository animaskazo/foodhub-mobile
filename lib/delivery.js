// Repartidor propio: lógica pura (sin red) para poder testearla.
//
// Un miembro del equipo con rol driver ve solo los pedidos de delivery que reparte
// el local (no los de Uber Direct): los libres y los que tomó él. Toma uno
// (driver_id + picked_up_at) y lo marca entregado con una foto (delivery_photo_url).

const DELIVERY_TYPES = ['delivery', 'dispatch', 'despacho', 'shipping'];
const CLOSED_STATUSES = ['delivered', 'cancelled', 'refunded'];

export const isDeliveryOrder = order =>
  DELIVERY_TYPES.includes(String(order?.delivery_type || order?.order_type || '').trim().toLowerCase());

// Reparto propio: delivery que no va por Uber Direct.
export const isOwnDelivery = order =>
  isDeliveryOrder(order) && order?.delivery_provider !== 'uber_direct' && !order?.uber_delivery_id;

// El repartidor puede entregarlo mientras no esté cerrado.
export const canDeliver = order => isOwnDelivery(order) && !CLOSED_STATUSES.includes(order?.status);

export const DELIVERY_PHOTO_FOLDER = 'deliveries';

export function deliveryPhotoPath(orderId) {
  const id = String(orderId || '').trim();
  if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error('Pedido no válido.');
  return `${DELIVERY_PHOTO_FOLDER}/${id}.jpg`;
}

// Lo que ve el repartidor: reparto propio libre o tomado por él.
export const visibleToDriver = (order, driverId) =>
  isOwnDelivery(order) && (!order?.driver_id || order.driver_id === driverId);

// Siguiente paso del repartidor en un pedido: tomarlo, entregarlo o nada.
export function driverStep(order, driverId) {
  if (!driverId || !canDeliver(order)) return null;
  if (!order.driver_id) return 'take';
  return order.driver_id === driverId ? 'deliver' : null;
}
