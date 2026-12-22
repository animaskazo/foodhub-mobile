import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Bike, ChevronRight, PackageCheck } from 'lucide-react-native';
import ScreenHeader from '../components/ScreenHeader';
import UserAvatar from '../components/UserAvatar';
import { TAB_BAR_CLEARANCE } from '../components/TabBar';
import { useMyProfile } from '../lib/profile';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { fmtMoney, getOrderById, peekMyStore } from '../lib/store';
import DriverOrderSheet from '../components/DriverOrderSheet';
import { driverDaySummary } from '../lib/delivery';
import { getDriverDay, peekDriverDay } from '../lib/driverMode';
import { useOrdersRealtime } from '../lib/useOrdersRealtime';

const time = iso => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
const todayLabel = () => {
  const text = new Date().toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function Kpi({ label, value, last }) {
  return <View style={[s.kpi, !last && s.kpiDivider]} accessible accessibilityLabel={`${label}: ${value}`}>
    <Text style={s.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={s.kpiLabel} numberOfLines={1}>{label}</Text>
  </View>;
}

// Vista principal del repartidor: cuántas entregas lleva hoy, lo que queda por
// repartir y sus entregas del día. Se actualiza sola cuando cambian los pedidos.
export default function DriverHomeScreen({ active, onProfile, onOpenDeliveries }) {
  const profile = useMyProfile();
  const [day, setDay] = useState(() => peekDriverDay());
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  // Detalle de una entrega de hoy (se trae completo: productos y pagos).
  const [selected, setSelected] = useState(null);
  const [opening, setOpening] = useState(null);
  const openOrder = id => {
    if (opening) return;
    setOpening(id);
    getOrderById(id).then(order => { if (order) setSelected(order); })
      .catch(() => setError('No se pudo abrir el pedido. Inténtalo de nuevo.'))
      .finally(() => setOpening(null));
  };
  const load = useCallback(() => getDriverDay()
    .then(next => { setDay(next); setError(next.error); })
    .catch(err => setError(err.message || 'No se pudo cargar tu resumen.')), []);

  useEffect(() => { if (active) load(); }, [active, load]);
  const updateSelected = saved => { setSelected(current => (current?.id === saved.id ? { ...current, ...saved } : current)); load(); };
  useOrdersRealtime({ organizationId: peekMyStore()?.org?.id, enabled: active, onChange: load });

  const refresh = () => { setRefreshing(true); load().finally(() => setRefreshing(false)); };
  const summary = driverDaySummary(day?.delivered, day?.ready, day?.driverId);
  const pending = summary.waiting + summary.onTheWay;
  const name = profile.name || peekMyStore()?.staff?.full_name;

  return <View style={s.container}>
    <ScreenHeader title="Resumen" actionWidth={44} action={<Pressable style={s.avatarButton} onPress={onProfile}
      accessibilityRole="button" accessibilityLabel={`Mi cuenta${name ? `, ${name}` : ''}`}>
      <UserAvatar url={profile.url} name={name} size={30} />
    </Pressable>} />
    <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {!day ? <View style={s.loading}><ActivityIndicator color="#8E8E93" /></View> : <>
        <View style={s.hero} accessible accessibilityLabel={`${summary.deliveredCount} entregas hoy, ${fmtMoney(summary.deliveredTotal)} en pedidos`}>
          <Text style={s.heroLabel}>Entregas hoy</Text>
          <Text style={s.heroValue}>{summary.deliveredCount}</Text>
          <Text style={s.heroSub}>{todayLabel()} · {fmtMoney(summary.deliveredTotal)} en pedidos</Text>
        </View>

        <View style={s.kpis}>
          <Kpi label="Por tomar" value={String(summary.waiting)} />
          <Kpi label="En camino" value={String(summary.onTheWay)} />
          <Kpi label="Promedio" value={summary.avgMinutes == null ? '—' : `${summary.avgMinutes} min`} last />
        </View>

        {pending > 0 && <Pressable onPress={onOpenDeliveries} accessibilityRole="button"
          accessibilityLabel={`Ver ${pending} ${pending === 1 ? 'pedido listo' : 'pedidos listos'} para repartir`}
          style={({ pressed }) => [s.cta, pressed && { opacity: 0.8 }]}>
          <Bike size={20} color="#fff" />
          <Text style={s.ctaText}>{pending === 1 ? 'Ver 1 pedido listo' : `Ver ${pending} pedidos listos`}</Text>
        </Pressable>}

        {error ? <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text> : null}

        <Text style={s.sectionTitle} accessibilityRole="header">Entregados hoy</Text>
        {summary.deliveredCount === 0 ? <View style={s.empty}>
          <PackageCheck size={32} color="#A1A1A6" strokeWidth={1.75} />
          <Text style={s.emptyText}>Aún no entregas pedidos hoy. Cuando marques uno como entregado, aparece aquí.</Text>
        </View> : <View style={s.group}>
          {day.delivered.map((order, index) => <Pressable key={order.id} onPress={() => openOrder(order.id)} accessibilityRole="button" accessibilityHint="Abre el detalle"
            accessibilityLabel={`Pedido ${order.order_number}, ${order.customer_name || 'cliente'}, ${order.delivery_address || ''}, ${fmtMoney(order.total)}, entregado a las ${time(order.delivered_at)}`}
            style={({ pressed }) => [s.row, pressed && s.rowPressed]}>
            <View style={[s.rowBody, index < day.delivered.length - 1 && s.divider]}>
              <View style={{ flex: 1 }}>
                {/* Resumen de la entrega: cliente, dirección y total. */}
                <Text style={s.rowTitle} numberOfLines={1}>{String(order.customer_name || '').trim() || order.order_number}</Text>
                <Text style={s.rowSub} numberOfLines={1}>{[order.delivery_address, fmtMoney(order.total)].filter(Boolean).join(' · ')}</Text>
              </View>
              <Text style={s.rowTime}>{time(order.delivered_at)}</Text>
              {opening === order.id ? <ActivityIndicator size="small" color="#8E8E93" /> : <ChevronRight size={16} color="#C4C4C7" />}
            </View>
          </Pressable>)}
        </View>}
      </>}
    </ScrollView>
    {selected && <DriverOrderSheet order={selected} onClose={() => setSelected(null)} onOrderUpdated={updateSelected} />}
  </View>;
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  avatarButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: TAB_BAR_CLEARANCE + 16 },
  loading: { paddingTop: 80, alignItems: 'center' },
  hero: { alignItems: 'center', paddingVertical: 20 },
  heroLabel: { fontSize: 15, fontWeight: '600', color: '#6E6E73' },
  heroValue: { fontSize: 64, lineHeight: 72, fontWeight: '700', color: '#000', letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  heroSub: { fontSize: 14, color: '#6E6E73', marginTop: 2, textAlign: 'center' },
  kpis: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 18, paddingVertical: 14, marginTop: 4 },
  kpi: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  kpiDivider: { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: '#E2E2DE' },
  kpiValue: { fontSize: 22, fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  kpiLabel: { fontSize: 12, color: '#6E6E73', marginTop: 2 },
  cta: { minHeight: 56, borderRadius: 16, backgroundColor: '#000', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 16 },
  ctaText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  error: { fontSize: 13, color: '#B42318', textAlign: 'center', marginTop: 12 },
  sectionTitle: { color: '#6E6E73', fontSize: 13, fontWeight: '600', letterSpacing: 0.2, textTransform: 'uppercase', marginTop: 28, marginBottom: 8, marginHorizontal: 16 },
  group: { backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' },
  row: { paddingLeft: 16, backgroundColor: '#fff' },
  rowPressed: { backgroundColor: '#EDEDEA' },
  rowBody: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 12, paddingVertical: 8 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  rowTitle: { fontSize: 16, fontWeight: '600', color: '#111' },
  rowSub: { fontSize: 13, color: '#6E6E73', marginTop: 2 },
  rowTime: { fontSize: 15, color: '#8E8E93', fontVariant: ['tabular-nums'] },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 28, paddingHorizontal: 24, backgroundColor: '#fff', borderRadius: 18 },
  emptyText: { fontSize: 14, lineHeight: 20, color: '#6E6E73', textAlign: 'center' },
});
