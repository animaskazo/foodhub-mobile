// Resumen del día para el widget (pura, sin React Native: se prueba con node --test).
// Misma regla que el Resumen de la app: cuentan todos los pedidos menos anulados y reembolsados.
const NOT_REVENUE = ['cancelled', 'refunded'];
const STATUS = { scheduled: 'Programado', pending: 'Pendiente', confirmed: 'Confirmado', preparing: 'En cocina', ready: 'Listo', delivered: 'Entregado' };

export const dayKey = date => {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export function channelOf(order) {
  if (order.order_type === 'online' || order.order_type === 'whatsapp') return 'Online';
  if (order.delivery_type === 'delivery') return 'Delivery';
  if (order.delivery_type === 'local' || order.order_type === 'table') return 'Local';
  return 'Retiro';
}

export function summarizeToday(orders, { business = '', now = new Date() } = {}) {
  const counted = (orders || []).filter(order => !NOT_REVENUE.includes(order.status));
  const revenue = counted.reduce((sum, order) => sum + (Number(order.total) || 0), 0);
  const byChannel = {};
  counted.forEach(order => {
    const key = channelOf(order);
    byChannel[key] = byChannel[key] || { label: key, orders: 0, revenue: 0 };
    byChannel[key].orders += 1;
    byChannel[key].revenue += Number(order.total) || 0;
  });
  const recent = [...counted].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 4)
    .map(order => {
      const at = new Date(order.created_at);
      return {
        number: String(order.order_number || order.id).slice(0, 8),
        total: Math.round(Number(order.total) || 0),
        status: STATUS[order.status] || '',
        time: `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`,
      };
    });
  return {
    day: dayKey(now),
    revenue: Math.round(revenue),
    orders: counted.length,
    business,
    updatedAt: now.toISOString(),
    signedOut: false,
    channels: Object.values(byChannel).sort((a, b) => b.revenue - a.revenue).map(c => ({ ...c, revenue: Math.round(c.revenue) })),
    recent,
  };
}

// Lo que muestra el widget al empezar un día nuevo (entrada programada a medianoche).
export const emptyDay = (props, date) => ({ ...props, day: dayKey(date), revenue: 0, orders: 0, channels: [], recent: [] });
