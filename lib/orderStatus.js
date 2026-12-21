export const EDITABLE_ORDER_STATUSES = [
  'scheduled', 'pending', 'confirmed', 'preparing', 'delivered', 'cancelled', 'refunded',
];

export function orderStatusPatch(status) {
  if (![...EDITABLE_ORDER_STATUSES, 'ready'].includes(status)) throw new Error('Selecciona un estado válido.');
  if (status === 'ready') return { status, ready_at: new Date().toISOString() };
  if (status === 'delivered') return { status, delivered_at: new Date().toISOString() };
  return { status };
}

export const isRevenueOrderStatus = status => !['cancelled', 'refunded'].includes(status);
