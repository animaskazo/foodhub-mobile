import React from 'react';
import { savedLineDiscount } from '../lib/cart';
import CartSheet from '../screens/CartSheet';
import { ORDER_TYPE_LABELS } from '../lib/store';
import { orderItemImage } from '../lib/newOrderAlerts';

// "Hoy 14:32", "Ayer 09:10" o "3 dic 18:05".
export function detailDate(iso) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  const now = new Date();
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, now)) return `Hoy ${time}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return `Ayer ${time}`;
  return `${d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })} ${time}`;
}

// Detalle de un pedido en la hoja de Pedidos. Sin onOrderUpdated queda en solo lectura
// (sin cambiar estado ni pago), como lo ve el super-admin en Negocios.
export default function OrderDetailSheet({ order, onClose, onOrderUpdated, subtitlePrefix }) {
  return <CartSheet
    visible={!!order}
    onClose={onClose}
    readOnly
    order={order}
    onOrderUpdated={onOrderUpdated}
    lines={(order?.order_items || []).map((it, i) => ({
      id: String(i),
      name: it.product_name,
      price: Number(it.unit_price) || 0,
      qty: it.quantity,
      ...savedLineDiscount(it),
      image: orderItemImage(it),
      variantLabel: (it.order_item_variants || []).map((v) => v.variant_option_name).filter(Boolean).join(' · ') || null,
      extrasLabel: (it.order_item_ingredients || []).length > 0
        ? `+ ${(it.order_item_ingredients || []).map((e) => e.ingredient_name).filter(Boolean).join(', + ')}`
        : null,
    }))}
    title={`${order?.order_number || order?.id.slice(0, 6) || 'Pedido'}`}
    subtitle={order
      ? [subtitlePrefix, detailDate(order.created_at), ORDER_TYPE_LABELS[order.delivery_type] || ORDER_TYPE_LABELS[order.order_type], order.customer_name]
        .filter(Boolean).join(' · ')
      : ''}
    totalOverride={order ? Number(order.total) || 0 : 0}
    subtotalOverride={order ? Number(order.subtotal) || 0 : 0}
    discountOverride={order ? Number(order.discount_amount) || 0 : 0}
  />;
}
