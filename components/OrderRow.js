import OrderStatusChips from './OrderStatusChips';
import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { ChevronRight, Ellipsis } from 'lucide-react-native';
import { fmtMoney, isCounted, STATUS_LABELS } from '../lib/store';
import OrderNextAction from './OrderNextAction';
import { useOrderExperience } from './OrderExperience';
import { orderWait, paymentState } from '../lib/orderExperience';
import { formatOrderDate } from '../lib/orderDate';


// Misma estructura en Resumen y Pedidos: número, cliente, fecha y estado.
export default function OrderRow({ order: o, onPress, onEditStatus, onOrderUpdated, prepMinutes = 0, first = false, last = false }) {
  const experience = useOrderExperience();
  const wait = orderWait(o, prepMinutes, experience?.now);
  const payment = paymentState(o);
  const code = o.order_number || o.id.slice(0, 6);
  const customer = o.customer_name?.trim() || 'Sin nombre';
  const date = formatOrderDate(o.created_at);
  const status = STATUS_LABELS[o.status] || o.status || 'Sin estado';
  return (
    <View style={[styles.card, first && styles.rowFirst, last && styles.rowLast]}>
    <Pressable
      onPress={onPress}
      delayPressIn={0}
      accessibilityRole="button"
      accessibilityLabel={`Pedido ${code}, ${customer}, ${date}, ${status}, ${payment.label}, ${fmtMoney(o.total)}`}
      style={({ pressed }) => [
        styles.row,
        pressed && styles.rowPressed,
      ]}
    >
      <View style={styles.infoRow}>
      <View style={styles.rowLeft}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {String(code).startsWith('#') ? code : `#${code}`}
        </Text>
        <Text style={styles.customer} numberOfLines={1}>{customer}</Text>
        <Text style={styles.rowSub}>{date}</Text>
        {wait && <Text style={[styles.wait, wait.late && styles.late]}>{wait.label}</Text>}
      </View>
      <View style={styles.amountRow}>
      <Text
        style={[styles.rowTotal, !isCounted(o.status) && styles.rowTotalCancelled]}
      >
        {fmtMoney(o.total)}
      </Text>
      <ChevronRight size={16} color="#C7C7CC" />
      </View>
      </View>
      <View style={styles.chipsRow}><OrderStatusChips order={o} /></View>
    </Pressable>
    <OrderNextAction order={o} onSaved={onOrderUpdated} compact />
    {onEditStatus && <Pressable onPress={onEditStatus} accessibilityRole="button"
      accessibilityLabel={`Editar estado del pedido ${code}`} hitSlop={4}
      style={({ pressed }) => [styles.menu, pressed && { opacity: 0.5 }]}>
      <Ellipsis size={22} color="#111" />
    </Pressable>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', backgroundColor: '#fff', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E5E5EA' },
  menu: { position: 'absolute', right: 6, top: 2, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: {
    alignItems: 'stretch',
    backgroundColor: '#fff',
    paddingTop: 16,
    paddingBottom: 16,
    paddingHorizontal: 14,
  },
  rowFirst: { borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  rowLast: {
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    borderBottomWidth: 0,
    marginBottom: 4,
  },
  rowPressed: { opacity: 0.55, backgroundColor: '#EFEFF2' },
  infoRow: { flexDirection: 'row', alignItems: 'center' },
  chipsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  rowLeft: { flex: 1, marginRight: 8 },
  rowTitle: { lineHeight: 24, fontSize: 18, fontWeight: '800', color: '#000', letterSpacing: -0.2 },
  customer: { lineHeight: 21, fontSize: 15, fontWeight: '500', color: '#3A3A3C', marginTop: 3 },
  rowSub: { lineHeight: 18, fontSize: 12, color: '#6E6E73', marginTop: 4 },
  wait: { fontSize: 12, lineHeight: 18, color: '#6E6E73', marginTop: 4 },
  late: { color: '#B42318', fontWeight: '600' },
  amountRow: { flexDirection: 'row', alignItems: 'center', marginTop: 28, gap: 4 },
  rowTotal: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#000' },
  rowTotalCancelled: { color: '#C7C7CC', textDecorationLine: 'line-through' },
});
