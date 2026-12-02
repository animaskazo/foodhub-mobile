export const ORDER_FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'local', label: 'Local' },
  { id: 'pickup', label: 'Retiro' },
  { id: 'delivery', label: 'Delivery' },
  { id: 'online', label: 'Online' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'scheduled', label: 'Programados' },
];

// Fulfillment and origin are independent: an online order can also be delivery.
export function orderMatchesFilter(order, filter) {
  if (filter === 'all') return true;
  const type = String(order.delivery_type || order.order_type || '').trim().toLowerCase();
  const origin = String(order.order_type || '').trim().toLowerCase();
  const payments = order.payments || [];
  switch (filter) {
    case 'local': return ['local', 'in_store', 'dine_in', 'dine-in', 'table', 'pos'].includes(type);
    case 'pickup': return ['pickup', 'pick_up', 'takeaway', 'take_away', 'retiro', 'retira'].includes(type);
    case 'delivery': return ['delivery', 'dispatch', 'despacho', 'shipping'].includes(type);
    case 'online': return ['online', 'web', 'website'].includes(origin) || payments.some(payment => payment.method === 'online_gateway');
    case 'whatsapp': return ['whatsapp', 'whatsapp_pay'].includes(origin) || payments.some(payment => payment.method === 'whatsapp_pay');
    case 'scheduled': return order.status === 'scheduled' || !!order.scheduled_at;
    default: return false;
  }
}
