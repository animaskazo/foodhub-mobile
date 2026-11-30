// Local Chilean numbers use the same +56 default as the FoodHub checkout.
// Explicit international prefixes are preserved; wa.me accepts digits only.
export function whatsappChatUrl(phone, message) {
  const raw = String(phone ?? '').trim();
  const international = raw.startsWith('+') || raw.startsWith('00');
  if (!raw || /[^\d\s+().-]/.test(raw)) return null;
  let digits = raw.replace(/\D/g, '').replace(/^0+/, '');
  if (!international && digits.length === 9) digits = `56${digits}`;
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

export function orderWhatsAppMessage(order) {
  const name = String(order.customer_name || '').trim();
  const code = String(order.order_number || order.id.slice(0, 6)).replace(/^#/, '');
  const intro = `Hola${name ? ` ${name}` : ''}, `;
  const messages = {
    pending: `recibimos tu pedido #${code}. En breve te confirmaremos su preparación.`,
    confirmed: `tu pedido #${code} está confirmado.`,
    preparing: `estamos preparando tu pedido #${code}.`,
    ready: `tu pedido #${code} fue entregado. ¡Gracias por tu compra!`,
    delivered: `tu pedido #${code} fue entregado. ¡Gracias por tu compra!`,
    scheduled: `te escribimos para confirmar los detalles de tu pedido programado #${code}.`,
    cancelled: `tu pedido #${code} fue anulado. Podemos ayudarte con cualquier consulta.`,
    refunded: `te escribimos sobre la devolución de tu pedido #${code}.`,
  };
  return intro + (messages[order.status] || `te escribimos por tu pedido #${code}.`);
}
