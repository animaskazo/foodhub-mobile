export const MANUAL_PAYMENT_METHODS = [
  { id: 'cash', label: 'Efectivo' },
  { id: 'card', label: 'Tarjeta' },
  { id: 'transfer', label: 'Transferencia' },
];

// A snapshot prevents confirming a different balance than the one reviewed.
export function paymentSnapshot(order) {
  return JSON.stringify([order.status, Number(order.total), (order.payments || []).map(payment =>
    [payment.id, payment.status, payment.method, Number(payment.amount)]).sort((a, b) => String(a[0]).localeCompare(String(b[0])))]);
}
export function manualPaymentPlan(order, method = 'cash') {
  if (!MANUAL_PAYMENT_METHODS.some(option => option.id === method)) throw new Error('Selecciona una forma de pago válida.');
  if (['cancelled', 'refunded'].includes(order.status)) throw new Error('Este pedido está anulado o reembolsado.');
  const total = Number(order.total);
  if (!Number.isFinite(total) || total <= 0) throw new Error('Este pedido no tiene saldo por cobrar.');
  const payments = order.payments || [];
  if (payments.some(payment => ['refunded', 'partial'].includes(payment.status))) throw new Error('Este pedido tiene una devolución o un pago parcial por revisar. Gestiona sus pagos desde la web.');
  if (payments.some(payment => !Number.isFinite(Number(payment.amount)) || Number(payment.amount) < 0)) throw new Error('Los importes del pedido necesitan revisión.');
  const paid = payments.filter(payment => payment.status === 'paid').reduce((sum, payment) => sum + Number(payment.amount), 0);
  const amount = Math.round((total - paid) * 100) / 100;
  if (amount <= 0) throw new Error('El pedido ya está pagado.');
  const pending = payments.filter(payment => payment.status === 'pending');
  if (pending.length > 1) throw new Error('Hay varios pagos pendientes. Revisa el pedido desde la web.');
  if (pending.some(payment => ['online_gateway', 'whatsapp_pay'].includes(payment.method))) throw new Error('Hay un pago online pendiente. Verifica su resultado desde la web antes de registrar otro pago.');
  return { method, amount, paid, pending: pending[0] || null };
}
