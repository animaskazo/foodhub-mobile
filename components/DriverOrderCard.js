import React, { useState } from 'react';
import { ActivityIndicator, Alert, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Banknote, Bike, ChevronRight, CircleCheck, MapPin } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { fmtMoney } from '../lib/store';
import { ACCENT_BLUE } from '../lib/colors';
import { amountToCollect, driverItems, waitingLabel } from '../lib/delivery';
import { takeOrder } from '../lib/driverMode';
import { useReduceMotion } from './PinPad';

const time = iso => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

// Estado del pedido para el repartidor: color y texto. El color nunca va solo:
// siempre lo acompaña la palabra (accesibilidad y modo de alto contraste).
function stateOf(order, driverId) {
  if (order.status === 'delivered') return { tone: 'done', label: `Entregado · ${time(order.delivered_at || order.created_at)}` };
  if (driverId && order.driver_id === driverId) return { tone: 'mine', label: 'En camino' };
  return { tone: 'free', label: `Listo · ${waitingLabel(order)}` };
}
const TONES = {
  free: { dot: '#8E8E93', text: '#3A3A3C' },
  mine: { dot: ACCENT_BLUE, text: ACCENT_BLUE },
  done: { dot: '#1E8E3E', text: '#187A3D' },
};

// Tarjeta del repartidor (lista Listos / Entregados). Entregado, queda resumida.
// Jerarquía: estado y espera → a dónde va (dirección, lo más grande) → para quién →
// qué lleva y cuánto. La acción principal vive en la misma tarjeta, junto a lo que
// afecta: "Tomar pedido" sin abrir el detalle. Al tocar, la tarjeta se hunde un
// poco al instante (respuesta en el press-in) y vuelve con un resorte sin rebote.
// Entregado: fila simple (cliente, dirección, hora y total) que abre el detalle.
// La misma fila en Repartos → Entregados y en Resumen → Entregados hoy.
export function DeliveredRow({ order, onPress, loading = false }) {
  const name = String(order.customer_name || '').trim() || order.order_number;
  const address = String(order.delivery_address || '').trim();
  const pending = amountToCollect(order) > 0;
  return <Pressable onPress={onPress} accessibilityRole="button"
    accessibilityLabel={`${name}, ${address}, entregado a las ${time(order.delivered_at || order.created_at)}, ${fmtMoney(order.total)}${pending ? ', pago pendiente' : ''}`}
    accessibilityHint="Abre el detalle"
    style={({ pressed }) => [s.row, pressed && s.rowPressed]}>
    <View style={{ flex: 1 }}>
      <Text style={s.rowTitle} numberOfLines={1}>{name}</Text>
      <Text style={s.rowSub} numberOfLines={1}>{address || 'Sin dirección'}</Text>
    </View>
    <View style={s.rowEnd}>
      <Text style={s.rowTime}>{time(order.delivered_at || order.created_at)}</Text>
      <Text style={[s.rowTotal, pending && { color: '#B25E00' }]}>{pending ? 'Pendiente' : fmtMoney(order.total)}</Text>
    </View>
    {loading ? <ActivityIndicator size="small" color="#8E8E93" /> : <ChevronRight size={16} color="#C4C4C7" strokeWidth={2.4} />}
  </Pressable>;
}

export default function DriverOrderCard(props) {
  if (props.order.status === 'delivered') return <DeliveredRow order={props.order} onPress={props.onPress} />;
  return <ActiveCard {...props} />;
}

function ActiveCard({ order, driverId, onPress, onOrderUpdated }) {
  const reduceMotion = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const [taking, setTaking] = useState(false);
  const delivered = order.status === 'delivered';
  const state = stateOf(order, driverId);
  const tone = TONES[state.tone];
  const name = String(order.customer_name || '').trim() || 'Cliente';
  const address = String(order.delivery_address || '').trim();
  const count = driverItems(order).reduce((sum, item) => sum + item.qty, 0);
  const collect = amountToCollect(order);
  const canTake = !delivered && !order.driver_id && !!onOrderUpdated;

  const press = to => {
    if (reduceMotion) return;
    Animated.spring(scale, { toValue: to, useNativeDriver: true, damping: 30, stiffness: 420, mass: 1 }).start();
  };
  const take = async () => {
    if (taking) return;
    setTaking(true);
    try {
      onOrderUpdated(await takeOrder(order));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Alert.alert('No se pudo tomar', err.message || 'Inténtalo de nuevo.');
    } finally { setTaking(false); }
  };

  const label = `${state.label}. ${address || 'Sin dirección'}. ${name}. ${count} ${count === 1 ? 'producto' : 'productos'}, total ${fmtMoney(order.total)}${collect ? (delivered ? `, pago pendiente ${fmtMoney(collect)}` : `, cobrar ${fmtMoney(collect)} al entregar`) : ', pagado'}`;

  return <Animated.View style={[s.card, { transform: [{ scale }] }]}>
    <Pressable onPress={onPress} onPressIn={() => press(0.98)} onPressOut={() => press(1)}
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Abre el detalle con el mapa"
      style={({ pressed }) => [s.body, pressed && reduceMotion && { opacity: 0.7 }]}>
      <View style={s.header}>
        <View style={[s.dot, { backgroundColor: tone.dot }]} />
        <Text style={[s.state, { color: tone.text }]} numberOfLines={1}>{state.label}</Text>
        <Text style={s.number} numberOfLines={1}>{order.order_number}</Text>
        <ChevronRight size={16} color="#C4C4C7" strokeWidth={2.4} />
      </View>

      {/* Entregado: la misma tarjeta, resumida (dirección en una línea, sin acción). */}
      {<>
        <View style={s.where}>
          <MapPin size={delivered ? 15 : 18} color={delivered ? '#6E6E73' : '#111'} strokeWidth={2.2} style={s.pin} />
          <Text style={[s.address, delivered && s.addressDone]} numberOfLines={delivered ? 1 : 2}>{address || 'Dirección no especificada'}</Text>
        </View>
        <Text style={s.name} numberOfLines={1}>{name}</Text>

        <View style={s.footer}>
          <Text style={s.meta} numberOfLines={1}>
            {count} {count === 1 ? 'producto' : 'productos'} · <Text style={s.total}>{fmtMoney(order.total)}</Text>
          </Text>
          {/* Estado del pago como texto con ícono, sin cajita de color. */}
          {collect > 0 ? <View style={s.payState}>
            <Banknote size={15} color="#B25E00" strokeWidth={2.2} />
            <Text style={s.collectText}>{delivered ? 'Pago pendiente' : 'Cobrar'} {fmtMoney(collect)}</Text>
          </View> : <View style={s.payState}>
            <CircleCheck size={15} color="#1E8E3E" strokeWidth={2.2} />
            <Text style={s.paid}>Pagado</Text>
          </View>}
        </View>
      </>}
    </Pressable>

    {canTake && <Pressable onPress={take} disabled={taking} accessibilityRole="button"
      accessibilityLabel={`Tomar el pedido ${order.order_number}`} accessibilityState={{ busy: taking, disabled: taking }}
      style={({ pressed }) => [s.take, pressed && { opacity: 0.75 }, taking && { opacity: 0.6 }]}>
      {taking ? <ActivityIndicator color="#fff" size="small" /> : <Bike size={18} color="#fff" strokeWidth={2.2} />}
      <Text style={s.takeText}>Tomar pedido</Text>
    </Pressable>}
  </Animated.View>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: '#fff', borderRadius: 14, marginBottom: 8 },
  rowPressed: { backgroundColor: '#EDEDEA' },
  rowTitle: { fontSize: 16, fontWeight: '600', color: '#111', letterSpacing: -0.3 },
  rowSub: { fontSize: 13, color: '#6E6E73', marginTop: 2 },
  rowEnd: { alignItems: 'flex-end' },
  rowTime: { fontSize: 15, fontWeight: '600', color: '#111', fontVariant: ['tabular-nums'] },
  rowTotal: { fontSize: 13, color: '#6E6E73', marginTop: 2, fontVariant: ['tabular-nums'] },
  card: { backgroundColor: '#fff', borderRadius: 20, marginBottom: 12, overflow: 'hidden',
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  state: { flex: 1, fontSize: 13, fontWeight: '600', letterSpacing: -0.1 },
  number: { fontSize: 13, color: '#8E8E93', fontVariant: ['tabular-nums'], maxWidth: '45%' },
  where: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 12 },
  pin: { marginTop: 2 },
  addressDone: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: '#3A3A3C', letterSpacing: -0.2 },
  address: { flex: 1, fontSize: 19, lineHeight: 24, fontWeight: '700', color: '#000', letterSpacing: -0.45 },
  name: { fontSize: 15, lineHeight: 20, color: '#3A3A3C', marginTop: 4, marginLeft: 26 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5EA' },
  meta: { flex: 1, fontSize: 14, color: '#6E6E73' },
  total: { fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  payState: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  collectText: { fontSize: 14, fontWeight: '700', color: '#B25E00', fontVariant: ['tabular-nums'] },
  paid: { fontSize: 14, fontWeight: '600', color: '#187A3D' },
  take: { minHeight: 50, marginHorizontal: 12, marginBottom: 12, borderRadius: 14, backgroundColor: '#000',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  takeText: { color: '#fff', fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
});
