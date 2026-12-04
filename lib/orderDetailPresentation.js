export function orderTimingText(order, now = Date.now()) {
  const created = Date.parse(order.created_at);
  if (!Number.isFinite(created)) return null;
  const minutes = Math.max(0, Math.floor((now - created) / 60000));
  const elapsed = minutes < 1 ? 'ahora' : minutes < 60 ? `hace ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`
    : minutes < 1440 ? `hace ${Math.floor(minutes / 60)} ${minutes < 120 ? 'hora' : 'horas'}` : `hace ${Math.floor(minutes / 1440)} días`;
  // There is no preparation-start timestamp: never present order age as time in the kitchen.
  return order.status === 'preparing' ? `En cocina · ingresó ${elapsed}` : `El pedido ingresó ${elapsed}`;
}
export function paymentDetailsText(order) {
  const paid = (order.payments || []).filter(payment => payment.status === 'paid' && Number(payment.amount) > 0);
  const labels = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia', online_gateway: 'Online', whatsapp_pay: 'WhatsApp Pay', klap: 'Klap' };
  const methods = [...new Set(paid.map(payment => payment.klap_order_id ? 'Klap' : labels[payment.method] || payment.method).filter(Boolean))];
  const payment = paid.length === 1 ? paid[0] : null;
  const reference = payment && (payment.method === 'online_gateway' || payment.method === 'klap')
    ? String(payment.klap_order_id || payment.reference_code || '').trim() : '';
  return { description: methods.length ? `El cliente pagó con ${methods.join(' y ')}` : '', reference };
}

export function paymentCardPresentation(payment, orderStatus, canEdit = false) {
  const pending = ['pending', 'partial'].includes(payment.key);
  return {
    label: payment.key === 'paid' ? 'El pedido ha sido pagado'
      : payment.key === 'pending' ? 'Pedido pendiente de pago'
        : payment.key === 'partial' ? 'Pedido con pago parcial' : payment.label,
    tone: payment.key === 'paid' ? 'paid' : pending ? 'pending' : 'neutral',
    canRegister: !!canEdit && pending && !['cancelled', 'refunded'].includes(orderStatus),
    showMethod: payment.key === 'paid' || payment.key === 'partial',
  };
}
