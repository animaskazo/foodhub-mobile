import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ExternalLink } from 'lucide-react-native';
import TabBar, { FLOATING_POS_CLEARANCE, TAB_BAR_CLEARANCE } from '../components/TabBar';
import { adminTabs } from '../components/MainTabs';
import { ACCENT_BLUE } from '../lib/colors';
import ScreenHeader from '../components/ScreenHeader';
import { Bone } from '../components/Skeleton';
import { summarizeChannels } from '../components/DashboardAnalytics';
import { Chip, Divider, Empty, Hero, KV, Kpi, KpiRow, ReportCard, Unavailable, VBars, plural, signedPct } from '../components/reports/ReportUI';
import { BusinessLogo } from './PlatformScreen';
import { CourtesyCard, SubscriptionCard } from '../components/platform/SubscriptionCards';
import { fmtMoney, STATUS_LABELS } from '../lib/store';
import { CONTROL_FILL, SCREEN_BACKGROUND } from '../lib/surfaces';
import { roleLabel } from '../lib/roles';
import { getBusinessDetail } from '../lib/superAdmin';
import { summarizePaymentMethods } from '../lib/paymentSummary';
import { platformWindows, lastActivity, storeUrl } from '../lib/platformData';
import { salesByDay, topProducts } from '../lib/reportData';
import { dateKey } from '../lib/dateRange';

const DAYS = 30;
const PAYMENT_LABELS = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia', other: 'Otros' };
const DATE = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });
const DAY_MONTH = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' });
const TIME = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clean = text => text.replace(/\./g, '');
const yesNo = value => (value ? 'Activo' : 'No');
// Subsecciones del detalle, en el orden del menú de chips.
const SECTIONS = [
  { key: 'summary', label: 'Resumen' },
  { key: 'subscription', label: 'Suscripción' },
  { key: 'sales', label: 'Ventas' },
  { key: 'orders', label: 'Pedidos' },
  { key: 'team', label: 'Equipo' },
  { key: 'settings', label: 'Configuración' },
];

// Fila de la sección Ventas: nombre y cifra arriba, contexto en gris debajo y una barra
// fina y suave. Más aire que MeterRow para que la lista se lea de un vistazo.
function SalesRow({ label, value, caption, ratio, first }) {
  return <View style={[s.salesRow, !first && s.salesRowGap]} accessible accessibilityLabel={`${label}: ${value}${caption ? `, ${caption}` : ''}`}>
    <View style={s.salesTop}>
      <Text style={s.salesLabel} numberOfLines={1}>{label}</Text>
      <Text style={s.salesValue} numberOfLines={1}>{value}</Text>
    </View>
    {caption ? <Text style={s.salesCaption} numberOfLines={1}>{caption}</Text> : null}
    <View style={s.salesTrack}><View style={[s.salesFill, { width: `${Math.max(0.02, Math.min(1, ratio || 0)) * 100}%` }]} /></View>
  </View>;
}

// Detalle de un negocio para el super-admin (solo lectura): estado, ventas de 30 días
// comparadas con los 30 anteriores, canales, pagos, más vendidos, equipo y configuración.
export default function BusinessDetailScreen({ id }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [section, setSection] = useState('summary');
  const { width } = useWindowDimensions();
  const pagerRef = useRef(null);
  const pageRefs = useRef({});
  const chipsRef = useRef(null);
  const chipFrames = useRef({});
  // Página destino de un salto por chip: mientras se anima, el deslizamiento no cambia el chip.
  const jumping = useRef(null);

  // Deja el chip elegido a la vista (con un poco del anterior asomando).
  const revealChip = key => {
    const frame = chipFrames.current[key];
    if (frame) chipsRef.current?.scrollTo({ x: Math.max(0, frame.x - (frame.index ? 40 : 16)), animated: true });
  };
  // Tocar un chip lleva a su página; tocar el activo vuelve arriba.
  const choose = key => {
    if (key === section) { pageRefs.current[key]?.scrollTo({ y: 0, animated: true }); return; }
    Haptics.selectionAsync().catch(() => {});
    setSection(key);
    revealChip(key);
    jumping.current = key;
    pagerRef.current?.scrollTo({ x: SECTIONS.findIndex(item => item.key === key) * width, animated: true });
  };
  // Al deslizar, el chip cambia apenas se pasa la mitad de la página.
  const onPagerScroll = event => {
    const index = Math.min(SECTIONS.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width)));
    const key = SECTIONS[index].key;
    if (jumping.current) { if (key === jumping.current && event.nativeEvent.contentOffset.x % width < 1) jumping.current = null; return; }
    if (key === section) return;
    Haptics.selectionAsync().catch(() => {});
    setSection(key);
    revealChip(key);
  };

  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    getBusinessDetail(id, { days: DAYS })
      .then(next => { if (live) { setData(next); setError(''); } },
        err => { if (live) setError(err?.message || 'No se pudo cargar el negocio.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id]);

  const refresh = () => {
    setRefreshing(true);
    getBusinessDetail(id, { days: DAYS }, { forceRefresh: true })
      .then(next => { setData(next); setError(''); }, err => setError(err?.message || 'No se pudo cargar el negocio.'))
      .finally(() => setRefreshing(false));
  };

  const report = useMemo(() => {
    const w = platformWindows(new Date(), DAYS);
    const all = data?.orders?.data || [];
    const current = all.filter(order => Date.parse(order.created_at) >= w.start);
    const previous = all.filter(order => Date.parse(order.created_at) < w.start);
    const counted = current.filter(order => !['cancelled', 'refunded'].includes(order.status));
    const revenue = counted.reduce((sum, order) => sum + (Number(order.total) || 0), 0);
    const previousRevenue = previous.filter(order => !['cancelled', 'refunded'].includes(order.status)).reduce((sum, order) => sum + (Number(order.total) || 0), 0);
    const range = { start: dateKey(new Date(w.start)), end: dateKey(new Date()) };
    return {
      revenue,
      count: counted.length,
      ticket: counted.length ? revenue / counted.length : 0,
      change: previousRevenue > 0 ? (revenue - previousRevenue) / previousRevenue : null,
      cancelled: current.length - counted.length,
      lastOrderAt: all[0]?.created_at || data?.recent?.data?.[0]?.created_at || null,
      days: salesByDay(current, range),
      channels: summarizeChannels(current),
      methods: summarizePaymentMethods(current).map(method => ({ ...method, label: PAYMENT_LABELS[method.key] || 'Otros' })),
      top: topProducts(current, 5),
    };
  }, [data]);

  const org = data?.organization?.data;
  const busy = loading && !refreshing;
  const visits = data?.visits?.data;
  const online = (data?.orders?.data || []).filter(order => order.order_type === 'online' && Date.parse(order.created_at) >= platformWindows(new Date(), DAYS).start && !['cancelled', 'refunded'].includes(order.status)).length;
  const channelMax = Math.max(...report.channels.map(item => item.revenue), 1);
  const methodMax = Math.max(...report.methods.map(item => item.revenue), 1);
  const topMax = Math.max(...report.top.map(item => item.qty), 1);
  const staff = data?.staff?.data || [];
  const products = data?.products?.data;
  const recent = data?.recent?.data || [];
  const ordersError = data?.orders?.error;

  const url = storeUrl(org?.slug);
  const openStore = () => {
    if (!url) return;
    WebBrowser.openBrowserAsync(url, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
      dismissButtonStyle: 'close', toolbarColor: '#FFFFFF', controlsColor: '#111111', createTask: false,
    }).catch(() => setError('No se pudo abrir la tienda. Inténtalo de nuevo.'));
  };

  // Contenido de cada subsección (una página del carrusel horizontal).
  const page = key => <>
      {error ? <Text style={s.error}>{error}</Text> : null}

      {key === 'summary' ? <>
      <View style={s.identity} accessibilityState={{ busy }}>
        {busy ? <Bone width={56} height={56} radius={15} /> : <BusinessLogo uri={org?.logo_url} name={org?.name} size={56} />}
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          {busy ? <><Bone width="60%" height={18} /><Bone width="45%" height={13} /></> : <>
            <Text style={s.name} numberOfLines={2}>{org?.name || 'Sin nombre'}</Text>
            <Text style={s.meta} numberOfLines={1}>{org?.created_at ? `En FoodHub desde ${clean(DATE.format(new Date(org.created_at)))}` : ''}</Text>
            <View style={s.chips}>
              <Chip tone={org?.is_active === false ? 'neutral' : 'ok'} label={org?.is_active === false ? 'Inactivo' : 'Activo'} />
              {org?.force_closed ? <Chip tone="warning" label="Cerrado" /> : null}
              {org?.plan ? <Chip tone="info" label={`Plan ${org.plan}`} /> : null}
            </View>
          </>}
        </View>
      </View>
      {url && !busy ? <Pressable onPress={openStore} accessibilityRole="link" accessibilityLabel={`Abrir la tienda: ${url.replace('https://', '')}`}
        style={({ pressed }) => [s.storeLink, pressed && { opacity: 0.6 }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.storeLabel}>Tienda online</Text>
          <Text style={s.storeUrl} numberOfLines={1}>{url.replace('https://', '')}</Text>
        </View>
        <ExternalLink size={18} color={ACCENT_BLUE} />
      </Pressable> : null}

      </> : null}

      {key === 'subscription' ? <>
      <SubscriptionCard loading={busy} result={data?.subscription} payments={data?.payments} />
      <CourtesyCard loading={busy} organizationId={id} businessName={org?.name} result={data?.subscription}
        history={data?.courtesyHistory} onChanged={refresh} />
      </> : null}

      {key === 'summary' ? <>
      <Hero loading={busy} label={`Ventas · últimos ${DAYS} días`} value={ordersError ? '—' : fmtMoney(report.revenue)}
        delta={report.change == null || ordersError ? null : { tone: Math.round(report.change * 100) > 0 ? 'up' : Math.round(report.change * 100) < 0 ? 'down' : 'flat', text: `${signedPct(report.change)} vs 30 días anteriores` }}
        note={ordersError ? 'Los pedidos no están disponibles por ahora.' : `Último pedido ${lastActivity(report.lastOrderAt)}.`} />

      <KpiRow>
        <Kpi loading={busy} value={report.count.toLocaleString('es-CL')} label="Pedidos"
          detail={report.cancelled ? plural(report.cancelled, 'cancelado', 'cancelados') : null} />
        <Kpi loading={busy} value={fmtMoney(report.ticket)} label="Ticket prom." />
        <Kpi loading={busy} value={visits == null ? '—' : visits.toLocaleString('es-CL')} label="Visitas web"
          detail={visits ? `${(online / visits * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}% compra` : null} />
      </KpiRow>

      <ReportCard loading={busy} title="Ventas por día"
        subtitle={report.days.best ? `Mejor día: ${clean(DAY_MONTH.format(report.days.best.date))} · ${fmtMoney(report.days.best.revenue)}` : 'Sin ventas en los últimos 30 días.'}>
        {busy || report.days.best ? <VBars loading={busy} height={110} highlight={report.days.best?.key}
          items={report.days.buckets.map(bucket => ({ key: bucket.key, value: bucket.revenue, label: String(bucket.date.getDate()), a11y: `${clean(DAY_MONTH.format(bucket.date))}: ${fmtMoney(bucket.revenue)}` }))} /> : null}
      </ReportCard>

      </> : null}

      {key === 'sales' ? <>
      {!busy && !report.channels.length && !report.methods.length && !report.top.length ? <ReportCard><Empty text={ordersError ? 'Los pedidos no están disponibles por ahora.' : 'Sin ventas en los últimos 30 días.'} /></ReportCard> : null}
      {!busy && report.channels.length ? <ReportCard title="Por canal" style={s.salesCard}>
        {report.channels.map((item, index) => <SalesRow key={item.key} first={index === 0} label={item.label}
          value={fmtMoney(item.revenue)} caption={`${item.percent}% · ${plural(item.count, 'pedido', 'pedidos')}`} ratio={item.revenue / channelMax} />)}
      </ReportCard> : null}

      {!busy && report.methods.length ? <ReportCard title="Métodos de pago" style={s.salesCard}>
        {report.methods.map((item, index) => <SalesRow key={item.key} first={index === 0} label={item.label}
          value={fmtMoney(item.revenue)} caption={`${item.percent}% · ${plural(item.count, 'pedido', 'pedidos')}`} ratio={item.revenue / methodMax} />)}
      </ReportCard> : null}

      {!busy && report.top.length ? <ReportCard title="Más vendidos" subtitle="Por unidades, últimos 30 días." style={s.salesCard}>
        {report.top.map((item, index) => <SalesRow key={item.name} first={index === 0} label={`${index + 1}. ${item.name}`}
          value={plural(item.qty, 'unidad', 'unidades')} caption={fmtMoney(item.revenue)} ratio={item.qty / topMax} />)}
      </ReportCard> : null}

      </> : null}

      {key === 'orders' ? <ReportCard loading={busy} title="Últimos pedidos">
        {data?.recent?.error ? <Unavailable /> : recent.length ? recent.map((order, index) => <View key={order.id}>
          {index > 0 ? <Divider /> : null}
          <View style={s.order} accessible accessibilityLabel={`Pedido ${order.order_number}, ${order.customer_name || 'sin cliente'}, ${STATUS_LABELS[order.status] || order.status}, ${fmtMoney(order.total)}`}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.orderTitle} numberOfLines={1}>#{order.order_number}{order.customer_name ? ` · ${order.customer_name}` : ''}</Text>
              <Text style={s.orderSub} numberOfLines={1}>{clean(DAY_MONTH.format(new Date(order.created_at)))} · {TIME.format(new Date(order.created_at))} · {STATUS_LABELS[order.status] || order.status}</Text>
            </View>
            <Text style={s.orderTotal}>{fmtMoney(order.total)}</Text>
          </View>
        </View>) : !busy ? <Empty text="Este negocio aún no tiene pedidos." /> : null}
      </ReportCard> : null}

      {key === 'team' ? <ReportCard loading={busy} title="Equipo" subtitle={staff.length ? plural(staff.length, 'persona', 'personas') : null}>
        {data?.staff?.error ? <Unavailable /> : staff.length ? staff.map((member, index) => <View key={member.id}>
          {index > 0 ? <Divider /> : null}
          <View style={s.member} accessible accessibilityLabel={`${member.full_name || 'Sin nombre'}, ${roleLabel(member.role)}${member.is_active === false ? ', inactivo' : ''}`}>
            <Text style={s.memberName} numberOfLines={1}>{member.full_name || 'Sin nombre'}</Text>
            {member.is_active === false ? <Chip tone="neutral" label="Inactivo" /> : null}
            <Text style={s.memberRole}>{roleLabel(member.role)}</Text>
          </View>
        </View>) : !busy ? <Empty text="Sin personas registradas." /> : null}
      </ReportCard> : null}

      {key === 'settings' ? <ReportCard loading={busy} title="Configuración">
        {org ? <View style={{ marginTop: 8 }}>
          <KV label="Productos" value={products ? `${products.available} de ${products.total} disponibles` : '—'} />
          <KV label="WhatsApp" value={yesNo(org.whatsapp_inbox_enabled)} />
          <KV label="Uber Direct" value={yesNo(org.uber_enabled)} />
          <KV label="Mesas (salón)" value={yesNo(org.dine_in_enabled)} />
          {Array.isArray(org.delivery_modes) && org.delivery_modes.length ? <KV label="Entrega" value={org.delivery_modes.join(', ')} /> : null}
          {org.phone ? <KV label="Teléfono" value={org.phone} /> : null}
          {org.email ? <KV label="Correo" value={org.email} /> : null}
          {org.address ? <Text style={s.address}>{org.address}</Text> : null}
          {org.force_closed && org.closed_message ? <Text style={s.address}>Mensaje de cierre: {org.closed_message}</Text> : null}
        </View> : !busy ? <Unavailable /> : null}
      </ReportCard> : null}
  </>;

  // Mismo armado que Productos: franja superior blanca con el encabezado, contenido sobre
  // el fondo gris y la barra de pestañas abajo (Negocios activa).
  return <SafeAreaView style={s.safe} edges={['top']}>
    <StatusBar style="dark" />
    <ScreenHeader title={org?.name || 'Negocio'} onBack={() => router.back()} action={url ? <Pressable onPress={openStore}
      accessibilityRole="link" accessibilityLabel={`Abrir la tienda de ${org?.name || 'este negocio'}`}
      style={({ pressed }) => [s.headerButton, pressed && { opacity: 0.5 }]}>
      <ExternalLink size={20} color="#737373" />
    </Pressable> : null} />
    <ScrollView ref={chipsRef} horizontal showsHorizontalScrollIndicator={false} style={s.menu} contentContainerStyle={s.menuContent}
      accessibilityRole="tablist">
      {SECTIONS.map((item, index) => {
        const selected = section === item.key;
        return <Pressable key={item.key} onPress={() => choose(item.key)} accessibilityRole="tab" accessibilityState={{ selected }}
          onLayout={event => { chipFrames.current[item.key] = { x: event.nativeEvent.layout.x, index }; }}
          style={({ pressed }) => [s.chip, selected && s.chipSelected, pressed && !selected && { opacity: 0.7 }]}>
          <Text style={[s.chipText, selected && s.chipTextSelected]}>{item.label}</Text>
        </Pressable>;
      })}
    </ScrollView>
    <View style={s.screen}>
    <ScrollView ref={pagerRef} horizontal pagingEnabled showsHorizontalScrollIndicator={false} directionalLockEnabled
      scrollEventThrottle={16} onScroll={onPagerScroll}
      onScrollBeginDrag={() => { jumping.current = null; }} onMomentumScrollEnd={() => { jumping.current = null; }} keyboardShouldPersistTaps="handled">
      {SECTIONS.map(item => <ScrollView key={item.key} ref={node => { pageRefs.current[item.key] = node; }} style={{ width }}
        contentContainerStyle={s.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {page(item.key)}
      </ScrollView>)}
    </ScrollView>
    </View>
    <TabBar tabs={adminTabs()} active="platform" onChange={id => {
      if (id === 'products') router.replace('/products');
      else router.dismissTo({ pathname: '/', params: { section: id } });
    }} />
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { padding: 16, paddingBottom: TAB_BAR_CLEARANCE + FLOATING_POS_CLEARANCE + 16 },
  salesCard: { padding: 20, marginBottom: 16 },
  salesRow: { marginTop: 18 },
  salesRowGap: { marginTop: 26 },
  salesTop: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  salesLabel: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 21, color: '#000' },
  salesValue: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: '#000', fontVariant: ['tabular-nums'] },
  salesCaption: { fontSize: 13, lineHeight: 18, color: '#8E8E93', marginTop: 2, fontVariant: ['tabular-nums'] },
  salesTrack: { height: 4, borderRadius: 2, backgroundColor: '#F2F2F0', overflow: 'hidden', marginTop: 10 },
  salesFill: { height: '100%', borderRadius: 2, backgroundColor: ACCENT_BLUE, opacity: 0.55 },
  menu: { flexGrow: 0, backgroundColor: '#fff' },
  menuContent: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12, gap: 8 },
  chip: { height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: CONTROL_FILL, alignItems: 'center', justifyContent: 'center' },
  chipSelected: { backgroundColor: '#000' },
  chipText: { fontSize: 15, fontWeight: '600', color: '#000' },
  chipTextSelected: { color: '#fff' },
  headerButton: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  storeLink: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 10 },
  storeLabel: { fontSize: 13, color: '#8E8E93' },
  storeUrl: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: ACCENT_BLUE },
  error: { color: '#C4161C', fontSize: 14, lineHeight: 19, marginBottom: 10 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#fff', borderRadius: 20, padding: 16, marginBottom: 10 },
  name: { fontSize: 20, lineHeight: 25, fontWeight: '700', color: '#000', letterSpacing: -0.4 },
  meta: { fontSize: 14, color: '#8E8E93' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  order: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  orderTitle: { fontSize: 16, lineHeight: 21, fontWeight: '500', color: '#000' },
  orderSub: { fontSize: 14, lineHeight: 19, color: '#8E8E93', fontVariant: ['tabular-nums'] },
  orderTotal: { fontSize: 16, fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  member: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  memberName: { flex: 1, fontSize: 16, color: '#000' },
  memberRole: { fontSize: 14, color: '#8E8E93' },
  address: { fontSize: 14, lineHeight: 19, color: '#6E6E73', marginTop: 8 },
});
