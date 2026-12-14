// Canal de un pedido (Retiro, Delivery, Local u Otros). Sin dependencias: se usa en la app y en tests.
export function classifyOrderChannel(order) {
  const deliveryType = String(order?.delivery_type || '').trim().toLowerCase();
  const orderType = String(order?.order_type || '').trim().toLowerCase();
  const values = [deliveryType, orderType];
  if (values.some(value => ['delivery', 'dispatch', 'despacho', 'shipping'].includes(value))) return 'delivery';
  if (values.some(value => ['pickup', 'pick_up', 'takeaway', 'take_away', 'retiro', 'retira'].includes(value))) return 'pickup';
  if (values.some(value => ['local', 'in_store', 'dine_in', 'dine-in', 'table', 'pos'].includes(value))) return 'local';
  return 'other';
}
