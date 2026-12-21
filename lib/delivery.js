// Modo repartidor: lógica pura (sin red ni almacenamiento) para poder testearla.
//
// Un repartidor propio usa una cuenta normal de vendedor con "Modo repartidor"
// activado en ese teléfono. Ve solo los pedidos de delivery que reparte el local
// (no los de Uber Direct, que lleva un repartidor de Uber) y los marca
// entregados con una foto. La foto se guarda con el id del pedido en el nombre,
// así el admin la encuentra sin una columna nueva en la base.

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

// Solo tiene sentido buscar la foto en pedidos propios ya entregados.
export const mayHaveDeliveryPhoto = order => isOwnDelivery(order) && order?.status === 'delivered';
