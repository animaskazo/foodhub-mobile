export const ACTIVE_ORDER_STATUSES = ['pending', 'confirmed', 'preparing', 'scheduled'];
export const HISTORY_ORDER_STATUSES = ['ready', 'delivered', 'cancelled', 'refunded'];
const NEXT = {
  pending: { status: 'confirmed', label: 'Confirmar pedido' },
  confirmed: { status: 'preparing', label: 'Iniciar preparación' },
  preparing: { status: 'delivered', label: 'Marcar como listo' },
};
export const nextOrderAction = status => NEXT[status] || null;
export const isActiveOrder = order => ACTIVE_ORDER_STATUSES.includes(order.status);
export const canUndoOrderStatus = (before, after) =>
  !after.uber_delivery_id && ['pending', 'confirmed', 'preparing'].includes(before.status)
  && ['pending', 'confirmed', 'preparing'].includes(after.status);

export function orderWait(order, prepMinutes = 0, now = Date.now()) {
  if (!isActiveOrder(order)) return null;
  const created = Date.parse(order.created_at);
  const scheduled = Date.parse(order.scheduled_at);
  if (Number.isFinite(scheduled) && scheduled > now) return { label: 'Programado', late: false };
  const start = Number.isFinite(scheduled) ? Math.max(created, scheduled) : created;
  if (!Number.isFinite(start)) return null;
  const minutes = Math.max(0, Math.floor((now - start) / 60000));
  const age = minutes < 1 ? 'Ahora' : minutes < 60 ? `Hace ${minutes} min`
    : minutes < 1440 ? `Hace ${Math.floor(minutes / 60)} h ${minutes % 60} min` : `Hace ${Math.floor(minutes / 1440)} días`;
  const late = ['pending', 'confirmed', 'preparing'].includes(order.status)
    && Number(prepMinutes) > 0 && minutes > Number(prepMinutes);
  return { label: late ? `Fuera de tiempo · ${age}` : age, late };
}

export function groupActiveOrders(orders) {
  const groups = [
    { key: 'pending', title: 'Recibidos', statuses: ['pending', 'confirmed'] },
    { key: 'preparing', title: 'En preparación', statuses: ['preparing'] },
    { key: 'scheduled', title: 'Programados', statuses: ['scheduled'] },
  ];
  return groups.map(group => {
    const data = orders.filter(order => group.statuses.includes(order.status))
      .sort((a, b) => Date.parse(a.scheduled_at || a.created_at) - Date.parse(b.scheduled_at || b.created_at));
    return { ...group, data, total: data.reduce((sum, order) => sum + (Number(order.total) || 0), 0) };
  }).filter(group => group.data.length);
}

export function paymentState(order) {
  const payments = order.payments || [];
  const total = Math.max(0, Number(order.total) || 0);
  const paid = payments.filter(payment => payment.status === 'paid')
    .reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) || 0), 0);
  const returned = payments.filter(payment => payment.status === 'refunded')
    .reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) || 0), 0);
  if (returned > 0) return { key: 'refunded', label: paid > 0 ? 'Pago con devolución' : 'Pago reembolsado', color: '#6E6E73', paid, returned };
  if (total === 0) return { key: 'free', label: 'Sin cobro', color: '#6E6E73', paid, returned };
  if (paid >= total) return { key: 'paid', label: 'Pagado', color: '#187A3D', paid, returned };
  if (paid > 0 || payments.some(payment => payment.status === 'partial')) return { key: 'partial', label: 'Pago parcial', color: '#9A5800', paid, returned };
  return { key: 'pending', label: 'Pago pendiente', color: '#9A5800', paid, returned };
}

export const ORDER_TABS = [
  { id: 'received', label: 'Recibidos', statuses: ['pending', 'confirmed', 'scheduled'] },
  { id: 'preparing', label: 'En preparación', statuses: ['preparing'] },
  { id: 'ready', label: 'Listos', statuses: ['ready', 'delivered'] },
];
export const orderMatchesTab = (order, tab) => ORDER_TABS.find(option => option.id === tab)?.statuses.includes(order.status) || false;
