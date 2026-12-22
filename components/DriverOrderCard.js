import React, { useState } from 'react';
import { ActivityIndicator, Alert, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { ArrowRight, Banknote, Bike, Check, ChevronRight, CircleCheck, User } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { fmtMoney } from '../lib/store';
import { ACCENT_BLUE } from '../lib/colors';
import { amountToCollect, elapsedLabel, orderNumberLabel, waitingLabel } from '../lib/delivery';
import { takeOrder } from '../lib/driverMode';
import { useReduceMotion } from './PinPad';

const time = iso => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

// Respuesta al tocar: la tarjeta se hunde apenas en el press-in y vuelve con un
// resorte sin rebote. Con Reducir movimiento, solo baja la opacidad.
function usePressScale() {
  const reduceMotion = useReduceMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const to = value => {
    if (reduceMotion) return;
    Animated.spring(scale, { toValue: value, useNativeDriver: true, damping: 30, stiffness: 420, mass: 1 }).start();
  };
  return { scale, reduceMotion, pressIn: () => to(0.98), pressOut: () => to(1) };
}


// Entregado: fila simple (cliente, dirección, hora y total) que abre el detalle.
// La misma fila en Repartos → Entregados y en Resumen → Entregados hoy.
export function DeliveredRow({ order, onPress, loading = false }) {
  const name = String(order.customer_name || '').trim() || order.order_number;
  const address = String(order.delivery_address || '').trim();
  const pending = amountToCollect(order) > 0;
  return <Pressable onPress={onPress} accessibilityRole="button"
    accessibilityLabel={`Pedido ${orderNumberLabel(order)}, entregado. ${name}, ${address}, a las ${time(order.delivered_at || order.created_at)}, ${fmtMoney(order.total)}${pending ? ', pago pendiente' : ''}`}
    accessibilityHint="Abre el detalle"
    style={({ pressed }) => [s.row, pressed && s.rowPressed]}>
    {/* Estado de un vistazo: check verde (entregado y pagado) o billete naranja (falta el pago). */}
    <View style={[s.rowBadge, pending && s.rowBadgePending]}>
      {pending ? <Banknote size={17} color="#B25E00" strokeWidth={2.4} /> : <Check size={18} color="#1E8E3E" strokeWidth={3} />}
    </View>
    <View style={{ flex: 1 }}>
      <Text style={s.rowTitle} numberOfLines={1}>{orderNumberLabel(order)}</Text>
      <Text style={s.rowSub} numberOfLines={1}>{[String(order.customer_name || '').trim(), address].filter(Boolean).join(' · ') || 'Sin dirección'}</Text>
    </View>
    <View style={s.rowEnd}>
      <Text style={s.rowTime}>{time(order.delivered_at || order.created_at)}</Text>
      <Text style={[s.rowTotal, pending && { color: '#B25E00' }]}>{pending ? 'Pendiente' : fmtMoney(order.total)}</Text>
    </View>
    {loading ? <ActivityIndicator size="small" color="#8E8E93" /> : <ChevronRight size={16} color="#C4C4C7" strokeWidth={2.4} />}
  </Pressable>;
}

// En camino: el pedido que el repartidor lleva ahora. Es lo más importante de la
// lista, así que se destaca: borde y etiqueta en el azul de la app, la dirección
// más grande y una acción clara para seguir con la entrega (abre el detalle con
// mapa, cobro y "Marcar entregado").
function OnTheWayCard({ order, onPress }) {
  const press = usePressScale();
  const address = String(order.delivery_address || '').trim() || 'Dirección no especificada';
  const since = elapsedLabel(order.picked_up_at);
  return <Animated.View style={[s.mine, { transform: [{ scale: press.scale }] }]}>
    <Pressable onPress={onPress} onPressIn={press.pressIn} onPressOut={press.pressOut} accessibilityRole="button"
      accessibilityLabel={`Pedido ${orderNumberLabel(order)}, en camino${since ? `, tomado ${since}` : ''}. ${address}. ${order.customer_name || 'Cliente'}, total ${fmtMoney(order.total)}`}
      accessibilityHint="Abre la entrega con el mapa"
      style={({ pressed }) => [s.mineBody, pressed && press.reduceMotion && { opacity: 0.7 }]}>
      <View style={s.mineHeader}>
        <View style={s.mineTag}>
          <Bike size={14} color="#fff" strokeWidth={2.4} />
          <Text style={s.mineTagText}>En camino</Text>
        </View>
        <Text style={s.mineSince} numberOfLines={1}>{since ? `Tomado ${since}` : ''}</Text>
      </View>
      <Text style={s.mineNumber} numberOfLines={1}>{orderNumberLabel(order)}</Text>
      <Text style={s.mineAddress} numberOfLines={2}>{address}</Text>
      {/* Cliente y pago, uno debajo del otro. */}
      <View style={s.mineInfo}>
        <View style={s.mineLine}>
          <User size={16} color="#6E6E73" strokeWidth={2.2} />
          <Text style={s.mineName} numberOfLines={1}>{String(order.customer_name || '').trim() || 'Cliente'}</Text>
        </View>
        <PayLine order={order} />
      </View>
      <View style={s.mineCta}>
        <Text style={s.mineCtaText}>Continuar entrega</Text>
        <ArrowRight size={18} color="#fff" strokeWidth={2.4} />
      </View>
    </Pressable>
  </Animated.View>;
}

// "Por cobrar $X" en naranja o "Pagado $X" en verde.
function PayLine({ order, small = false }) {
  const collect = amountToCollect(order);
  const due = collect > 0;
  const Icon = due ? Banknote : CircleCheck;
  return <View style={[s.mineLine, small && s.payLineSmall]}>
    <Icon size={small ? 13 : 16} color={due ? '#B25E00' : '#248A3D'} strokeWidth={2.4} />
    <Text style={[small ? s.payTextSmall : s.minePay, { color: due ? '#B25E00' : '#248A3D' }]} numberOfLines={1}>
      {due ? 'Por cobrar' : 'Pagado'} <Text style={s.minePayAmount}>{fmtMoney(due ? collect : order.total)}</Text>
    </Text>
  </View>;
}

// Por tomar: tarjeta plana y compacta. La dirección manda; debajo, cliente y total;
// a la derecha, "Tomar" sin abrir el detalle.
function FreeCard({ order, onPress, onOrderUpdated }) {
  const press = usePressScale();
  const [taking, setTaking] = useState(false);
  const address = String(order.delivery_address || '').trim() || 'Dirección no especificada';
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
  return <Animated.View style={[s.free, { transform: [{ scale: press.scale }] }]}>
    <Pressable onPress={onPress} onPressIn={press.pressIn} onPressOut={press.pressOut} accessibilityRole="button"
      accessibilityLabel={`Pedido ${orderNumberLabel(order)}, listo ${waitingLabel(order)}. ${address}. ${order.customer_name || 'Cliente'}, total ${fmtMoney(order.total)}`}
      accessibilityHint="Abre el detalle con el mapa"
      style={({ pressed }) => [s.freeBody, pressed && press.reduceMotion && { opacity: 0.7 }]}>
      <View style={s.freeHeader}>
        <Text style={s.freeNumber} numberOfLines={1}>{orderNumberLabel(order)}</Text>
        <Text style={s.freeWait} numberOfLines={1}>Listo · {waitingLabel(order)}</Text>
      </View>
      <Text style={s.freeAddress} numberOfLines={2}>{address}</Text>
      <Text style={s.freeMeta} numberOfLines={1}>{String(order.customer_name || '').trim() || 'Cliente'}</Text>
      <PayLine order={order} small />
    </Pressable>
    {onOrderUpdated && <Pressable onPress={take} disabled={taking} hitSlop={8} accessibilityRole="button"
      accessibilityLabel={`Tomar el pedido ${orderNumberLabel(order)}`} accessibilityState={{ busy: taking, disabled: taking }}
      style={({ pressed }) => [s.takeButton, pressed && { opacity: 0.75 }, taking && { opacity: 0.6 }]}>
      {taking ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.takeText}>Tomar</Text>}
    </Pressable>}
  </Animated.View>;
}

export default function DriverOrderCard({ order, driverId, onPress, onOrderUpdated }) {
  if (order.status === 'delivered') return <DeliveredRow order={order} onPress={onPress} />;
  if (driverId && order.driver_id === driverId) return <OnTheWayCard order={order} onPress={onPress} />;
  return <FreeCard order={order} onPress={onPress} onOrderUpdated={onOrderUpdated} />;
}

const s = StyleSheet.create({
  // Entregados
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: '#fff', borderRadius: 14, marginBottom: 8 },
  rowPressed: { backgroundColor: '#EDEDEA' },
  rowBadge: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#E3F5E8', alignItems: 'center', justifyContent: 'center' },
  rowBadgePending: { backgroundColor: '#FFF1DE' },
  rowTitle: { fontSize: 16, fontWeight: '700', color: '#111', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  rowSub: { fontSize: 13, color: '#6E6E73', marginTop: 2 },
  rowEnd: { alignItems: 'flex-end' },
  rowTime: { fontSize: 15, fontWeight: '600', color: '#111', fontVariant: ['tabular-nums'] },
  rowTotal: { fontSize: 13, color: '#6E6E73', marginTop: 2, fontVariant: ['tabular-nums'] },


  // En camino (destacado)
  mine: { backgroundColor: '#fff', borderRadius: 20, borderWidth: 2, borderColor: ACCENT_BLUE, marginBottom: 12 },
  mineBody: { padding: 16 },
  mineHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mineTag: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: ACCENT_BLUE },
  mineTagText: { color: '#fff', fontSize: 13, fontWeight: '700', letterSpacing: -0.1 },
  mineSince: { flex: 1, textAlign: 'right', fontSize: 13, color: '#6E6E73' },
  mineNumber: { fontSize: 24, lineHeight: 29, fontWeight: '700', color: '#000', letterSpacing: -0.6, marginTop: 12, fontVariant: ['tabular-nums'] },
  mineAddress: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: '#111', letterSpacing: -0.3, marginTop: 2 },
  mineInfo: { gap: 6, marginTop: 10 },
  mineLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mineName: { flex: 1, fontSize: 16, fontWeight: '500', color: '#111', letterSpacing: -0.3 },
  minePay: { flex: 1, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
  minePayAmount: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  mineCta: { minHeight: 48, marginTop: 14, borderRadius: 14, backgroundColor: ACCENT_BLUE,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  mineCtaText: { color: '#fff', fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },

  // Por tomar (compacta)
  free: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 16, marginBottom: 8, paddingRight: 14 },
  freeBody: { flex: 1, paddingLeft: 16, paddingVertical: 14 },
  freeHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  freeNumber: { fontSize: 19, lineHeight: 24, fontWeight: '700', color: '#000', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  freeWait: { flex: 1, fontSize: 12, fontWeight: '600', color: '#8E8E93', letterSpacing: 0.1 },
  freeAddress: { fontSize: 15, lineHeight: 20, fontWeight: '500', color: '#111', letterSpacing: -0.2, marginTop: 2 },
  payLineSmall: { gap: 5, marginTop: 4 },
  payTextSmall: { flex: 1, fontSize: 13, fontWeight: '600', letterSpacing: -0.1 },
  freeMeta: { fontSize: 13, color: '#6E6E73', marginTop: 3 },
  takeButton: { minWidth: 76, height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  takeText: { color: '#fff', fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
});
