// Presentation follows payment accounting; a partial payment is never shown as paid.
export function paymentChipPresentation(payment) {
  if (payment.key === 'paid') return { label: 'Pagado', tone: 'positive', check: true };
  if (payment.key === 'pending') return { label: 'Pago Pendiente', tone: 'danger', check: false };
  if (payment.key === 'partial') return { label: 'Pago parcial', tone: 'danger', check: false };
  return { label: payment.label, tone: 'neutral', check: false };
}
export function showsOrderDelay(order, late) {
  return !!late && ['pending', 'confirmed', 'preparing'].includes(order.status);
}
