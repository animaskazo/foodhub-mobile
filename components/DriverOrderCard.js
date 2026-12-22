import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Banknote, ChevronRight, MapPin } from 'lucide-react-native';
import { fmtMoney } from '../lib/store';
import { amountToCollect, driverItems } from '../lib/delivery';

const time = iso => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

// Tarjeta del repartidor. Antes de entregar: cliente, dirección, productos, total y
// cobro pendiente; entregado, solo el número y la hora.
export default function DriverOrderCard({ order, onPress }) {
  const delivered = order.status === 'delivered';
  const name = String(order.customer_name || '').trim() || 'Cliente';
  const count = driverItems(order).reduce((sum, item) => sum + item.qty, 0);
  const collect = delivered ? 0 : amountToCollect(order);
  const badge = delivered ? `Entregado ${time(order.delivered_at || order.created_at)}` : order.driver_id ? 'En camino' : 'Listo';
  const label = delivered ? `Pedido ${order.order_number}, ${badge}`
    : `Pedido ${order.order_number}, ${badge}, ${name}, ${order.delivery_address || 'sin dirección'}, ${count} productos, total ${fmtMoney(order.total)}${collect ? `, cobrar ${fmtMoney(collect)}` : ''}`;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
    style={({ pressed }) => [s.card, pressed && { opacity: 0.75 }]}>
    <View style={s.top}>
      <Text style={s.number}>{order.order_number}</Text>
      <View style={[s.badge, !delivered && order.driver_id && s.badgeOn, delivered && s.badgeDone]}>
        <Text style={[s.badgeText, !delivered && order.driver_id && { color: '#fff' }]}>{badge}</Text>
      </View>
      <ChevronRight size={18} color="#C4C4C7" />
    </View>
    {!delivered && <>
      <Text style={s.name}>{name}</Text>
      <View style={s.line}>
        <MapPin size={15} color="#8E8E93" />
        <Text style={s.address} numberOfLines={2}>{order.delivery_address || 'Dirección no especificada'}</Text>
      </View>
      <View style={s.line}>
        <Text style={s.meta}>{count} {count === 1 ? 'producto' : 'productos'} · {fmtMoney(order.total)}</Text>
        {collect > 0 && <View style={s.collect}><Banknote size={14} color="#8A5300" /><Text style={s.collectText}>Cobrar {fmtMoney(collect)}</Text></View>}
      </View>
    </>}
  </Pressable>;
}

const s = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 12, gap: 6 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  number: { flex: 1, fontSize: 17, fontWeight: '700', color: '#000' },
  badge: { paddingHorizontal: 10, height: 24, borderRadius: 12, backgroundColor: '#F2F2F2', justifyContent: 'center' },
  badgeOn: { backgroundColor: '#000' },
  badgeDone: { backgroundColor: '#E8F5EC' },
  badgeText: { fontSize: 12, fontWeight: '600', color: '#111' },
  name: { fontSize: 15, fontWeight: '600', color: '#111' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  address: { flex: 1, fontSize: 14, lineHeight: 19, color: '#3A3A3C' },
  meta: { flex: 1, fontSize: 13, color: '#6E6E73' },
  collect: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 24, borderRadius: 12, backgroundColor: '#FFF4E0' },
  collectText: { fontSize: 12, fontWeight: '700', color: '#8A5300' },
});
