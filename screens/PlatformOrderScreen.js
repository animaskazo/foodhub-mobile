import React, { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import ScreenHeader from '../components/ScreenHeader';
import { Bone } from '../components/Skeleton';
import { Divider, KV, ReportCard } from '../components/reports/ReportUI';
import { BusinessLogo } from './PlatformScreen';
import { fmtMoney, ORDER_DOT, STATUS_LABELS } from '../lib/store';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { getPlatformOrder } from '../lib/superAdmin';
import { summarizeTodayOrders } from '../lib/platformData';
import { methodBucket } from '../lib/reportData';

const METHOD_NAMES = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia', online: 'Pago online', other: 'Otro' };
const PAYMENT_STATUS = { completed: 'Pagado', paid: 'Pagado', approved: 'Pagado', pending: 'Pendiente', failed: 'Rechazado', refunded: 'Reembolsado', cancelled: 'Anulado' };
const DATE_TIME = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const TIME = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const when = iso => DATE_TIME.format(new Date(iso)).replace(/\./g, '');

// Detalle de un pedido de cualquier negocio para el super-admin. Solo lectura: los
// cambios de estado o pago los hace cada negocio desde su app.
export default function PlatformOrderScreen({ id }) {
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    getPlatformOrder(id)
      .then(next => { if (live) { setOrder(next); setError(''); } },
        err => { if (live) setError(err?.message || 'No se pudo cargar el pedido.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id]);

  const refresh = () => {
    setRefreshing(true);
    getPlatformOrder(id, { forceRefresh: true })
      .then(next => { setOrder(next); setError(''); }, err => setError(err?.message || 'No se pudo cargar el pedido.'))
      .finally(() => setRefreshing(false));
  };

  const busy = loading && !refreshing;
  const org = order?.organizations;
  const row = order ? summarizeTodayOrders([order], org ? [{ id: order.organization_id, ...org }] : []).rows[0] : null;
  // Los acompañamientos (parent_item_id) se muestran bajo su producto.
  const items = order?.order_items || [];
  const mains = items.filter(item => !item.parent_item_id);
  const childrenOf = itemId => items.filter(item => item.parent_item_id === itemId);
  const payments = order?.payments || [];
  const timeline = order ? [
    ['Recibido', order.created_at], ['Confirmado', order.confirmed_at], ['Listo', order.ready_at], ['Entregado', order.delivered_at],
  ].filter(([, at]) => at) : [];

  return <SafeAreaView style={s.safe} edges={['top']}>
    <StatusBar style="dark" />
    <ScreenHeader title={order ? `Pedido #${order.order_number}` : 'Pedido'} onBack={() => router.back()} />
    <ScrollView style={s.screen} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {error ? <Text style={s.error}>{error}</Text> : null}

      {busy ? <View style={s.card}><Bone width="50%" height={20} /><Bone width="70%" height={14} style={{ marginTop: 10 }} /><Bone width="35%" height={28} style={{ marginTop: 16 }} /></View> : order ? <>
        <Pressable onPress={() => router.push({ pathname: '/negocio', params: { id: order.organization_id } })} accessibilityRole="button"
          accessibilityLabel={`${org?.name || 'Negocio'}. Abre el detalle del negocio`}
          style={({ pressed }) => [s.business, pressed && { opacity: 0.6 }]}>
          <BusinessLogo uri={org?.logo_url} name={org?.name} size={36} />
          <Text style={s.businessName} numberOfLines={1}>{org?.name || 'Negocio'}</Text>
          <ChevronRight size={18} color="#C4C4C7" />
        </Pressable>

        <View style={s.card} accessible accessibilityLabel={`${STATUS_LABELS[order.status] || order.status}. Total ${fmtMoney(order.total)}. ${row?.channelLabel || ''}`}>
          <View style={s.statusRow}>
            <View style={[s.dot, { backgroundColor: ORDER_DOT[order.status] || '#C7C7CC' }]} />
            <Text style={s.status}>{STATUS_LABELS[order.status] || order.status}</Text>
            <Text style={s.channel}>{row?.channelLabel}</Text>
          </View>
          <Text style={s.total}>{fmtMoney(order.total)}</Text>
          <Text style={s.meta}>{when(order.created_at)}{order.scheduled_at ? ` · programado para ${when(order.scheduled_at)}` : ''}</Text>
          {order.status === 'cancelled' && order.cancellation_reason ? <Text style={s.cancel}>Motivo: {order.cancellation_reason}</Text> : null}
        </View>

        <ReportCard title="Productos" subtitle={`${mains.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)} unidades`}>
          {mains.map((item, index) => {
            const extras = [
              ...(item.order_item_variants || []).map(v => v.variant_option_name),
              ...(item.order_item_ingredients || []).map(i => i.ingredient_name),
              ...childrenOf(item.id).map(child => `${child.quantity > 1 ? `${child.quantity}× ` : ''}${child.product_name}`),
            ].filter(Boolean);
            return <View key={item.id || index}>
              {index > 0 ? <Divider /> : null}
              <View style={s.item}>
                <Text style={s.qty}>{item.quantity}×</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.itemName}>{item.product_name}</Text>
                  {extras.length ? <Text style={s.itemExtras}>{extras.join(' · ')}</Text> : null}
                </View>
                <Text style={s.itemPrice}>{fmtMoney(item.total_price ?? (item.unit_price || 0) * (item.quantity || 0))}</Text>
              </View>
            </View>;
          })}
          <Divider />
          <View style={{ marginTop: 6 }}>
            {order.subtotal != null ? <KV label="Subtotal" value={fmtMoney(order.subtotal)} /> : null}
            {Number(order.discount_amount) > 0 ? <KV label="Descuento" value={`−${fmtMoney(order.discount_amount)}`} tone="good" /> : null}
            {Number(order.delivery_fee) > 0 ? <KV label="Envío" value={fmtMoney(order.delivery_fee)} /> : null}
            <KV label="Total" value={fmtMoney(order.total)} strong />
          </View>
        </ReportCard>

        <ReportCard title="Pago">
          {payments.length ? payments.map((payment, index) => <View key={index} style={s.line}>
            <Text style={s.lineLabel}>{METHOD_NAMES[methodBucket(payment.method)]}{Number(payment.tip_amount) > 0 ? ` · propina ${fmtMoney(payment.tip_amount)}` : ''}</Text>
            <Text style={s.lineValue}>{fmtMoney(payment.amount)}</Text>
            <Text style={s.lineMuted}>{PAYMENT_STATUS[payment.status] || payment.status || ''}</Text>
          </View>) : <Text style={s.muted}>Sin pagos registrados.</Text>}
        </ReportCard>

        {order.customer_name || order.customer_phone || order.delivery_address || order.notes ? <ReportCard title="Cliente">
          <View style={{ marginTop: 6 }}>
            {order.customer_name ? <KV label="Nombre" value={order.customer_name} /> : null}
            {order.customer_phone ? <KV label="Teléfono" value={order.customer_phone} /> : null}
          </View>
          {order.delivery_address ? <Text style={s.note}>{order.delivery_address}{order.delivery_notes ? `\n${order.delivery_notes}` : ''}</Text> : null}
          {order.notes ? <Text style={s.note}>Nota: {order.notes}</Text> : null}
        </ReportCard> : null}

        {timeline.length > 1 ? <ReportCard title="Tiempos">
          <View style={{ marginTop: 6 }}>{timeline.map(([label, at]) => <KV key={label} label={label} value={TIME.format(new Date(at))} />)}</View>
        </ReportCard> : null}
      </> : null}
    </ScrollView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { padding: 16, paddingBottom: 48 },
  error: { color: '#C4161C', fontSize: 14, lineHeight: 19, marginBottom: 10 },
  business: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10 },
  businessName: { flex: 1, fontSize: 16, fontWeight: '600', color: '#000' },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 18, marginBottom: 10 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  status: { fontSize: 15, fontWeight: '600', color: '#000' },
  channel: { flex: 1, textAlign: 'right', fontSize: 14, color: '#8E8E93' },
  total: { fontSize: 34, lineHeight: 41, fontWeight: '700', color: '#000', marginTop: 10, letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  meta: { fontSize: 14, color: '#8E8E93', marginTop: 2 },
  cancel: { fontSize: 14, lineHeight: 19, color: '#C4161C', marginTop: 8 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  qty: { minWidth: 28, fontSize: 16, fontWeight: '600', color: '#8E8E93', fontVariant: ['tabular-nums'] },
  itemName: { fontSize: 16, lineHeight: 21, color: '#000' },
  itemExtras: { fontSize: 14, lineHeight: 19, color: '#8E8E93', marginTop: 2 },
  itemPrice: { fontSize: 16, fontWeight: '600', color: '#000', fontVariant: ['tabular-nums'] },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  lineLabel: { flex: 1, fontSize: 16, color: '#000' },
  lineValue: { fontSize: 16, fontWeight: '600', color: '#000', fontVariant: ['tabular-nums'] },
  lineMuted: { minWidth: 70, textAlign: 'right', fontSize: 14, color: '#8E8E93' },
  muted: { fontSize: 14, color: '#8E8E93', marginTop: 6 },
  note: { fontSize: 14, lineHeight: 19, color: '#3C3C43', marginTop: 10 },
});
