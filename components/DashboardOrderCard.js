import React from 'react';
import { View, Text, Image, Pressable, StyleSheet } from 'react-native';
import { fmtMoney, isCounted, STATUS_LABELS } from '../lib/store';
import { formatOrderDate } from '../lib/orderDate';
import { orderWait, paymentState, nextOrderAction } from '../lib/orderExperience';
import { useOrderExperience } from './OrderExperience';
import OrderStatusChips from './OrderStatusChips';
import OrderActions from './OrderActions';
import { HighlightBadge } from './OrderHighlight';

// business (opcional): { name, logo } para listas de varios negocios (Negocios, super-admin).
export default function DashboardOrderCard({ order, onPress, onEditStatus, onOrderUpdated, prepMinutes = 0, business }) {
  const experience = useOrderExperience();
  const wait = orderWait(order, prepMinutes, experience?.now);
  const code = String(order.order_number || order.id.slice(0, 6));
  const customer = order.customer_name?.trim() || 'Sin nombre';
  const date = formatOrderDate(order.created_at).replace(' - ', ' a las ');
  const payment = paymentState(order);
  const status = STATUS_LABELS[order.status] || order.status;
  return <View style={s.card}>
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={`${business ? `${business.name}. ` : ''}Pedido ${code}, ${customer}, ${date}, ${status}, ${payment.label}, ${fmtMoney(order.total)}`}
      style={({ pressed }) => [s.body, pressed && { opacity: 0.6 }]}>
      {business ? <View style={s.business}>
        {business.logo ? <Image source={{ uri: business.logo }} style={s.businessLogo} /> : null}
        <Text style={s.businessName} numberOfLines={1}>{business.name}</Text>
      </View> : null}
      <View style={s.heading}>
        <View style={s.codeRow}>
          <Text style={s.code} numberOfLines={1}>{code.includes('#') ? code : `#${code}`}</Text>
          <HighlightBadge />
        </View>
        <View style={s.amountRow}><Text style={[s.amount, !isCounted(order.status) && s.cancelled]}>{fmtMoney(order.total)}</Text><Image source={require('../assets/figma/order-chevron.png')} style={s.chevron} resizeMode="contain" /></View>
      </View>
      <View style={s.chips}><OrderStatusChips order={order} late={wait?.late} /></View>
      <Text style={s.customer} numberOfLines={2}>{customer}</Text>
      <Text style={s.date}>{date}</Text>
      {wait?.label === 'Programado' && <Text style={s.scheduled}>Programado</Text>}
    </Pressable>
    {!['ready', 'delivered'].includes(order.status) && (onEditStatus || (onOrderUpdated && nextOrderAction(order.status))) && <View style={s.actions}><OrderActions order={order} onEditStatus={onEditStatus} onOrderUpdated={onOrderUpdated} /></View>}
  </View>;
}
const s = StyleSheet.create({
  card: { borderRadius: 16, backgroundColor: '#fff', marginBottom: 16, padding: 16 },
  body: {},
  business: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  businessLogo: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#F2F2F0', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0, 0, 0, 0.08)' },
  businessName: { flex: 1, fontSize: 14, lineHeight: 18, fontWeight: '600', color: '#6E6E73' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  codeRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  code: { flexShrink: 1, fontSize: 24, lineHeight: 29, fontWeight: '800', color: '#000', letterSpacing: -0.4 },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 4 }, chevron: { width: 12, height: 12 }, amount: { fontSize: 20, lineHeight: 24, fontWeight: '500', color: '#000', letterSpacing: -0.5 }, cancelled: { color: '#8E8E93', textDecorationLine: 'line-through' },
  chips: { marginTop: 12 }, customer: { fontSize: 16, lineHeight: 19, fontWeight: '600', color: '#000', marginTop: 16 },
  date: { fontSize: 12, lineHeight: 15, color: '#111', marginTop: 8 }, scheduled: { fontSize: 12, lineHeight: 18, color: '#6E6E73', marginTop: 4 },
  actions: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#F2F2F7' },
});
