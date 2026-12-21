import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import ScreenHeader from '../components/ScreenHeader';
import SearchBar, { SearchButton } from '../components/SearchBar';
import SkeletonImage from '../components/SkeletonImage';
import { Bone } from '../components/Skeleton';
import { FLOATING_POS_CLEARANCE, TAB_BAR_CLEARANCE } from '../components/TabBar';
import { CHIP, Chip, Empty, Hero, Kpi, KpiRow, SectionTitle, Unavailable, fmtCompact, plural, signedPct } from '../components/reports/ReportUI';
import { ACCENT_BLUE } from '../lib/colors';
import { fmtMoney } from '../lib/store';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { getPlatformOverview, getPlatformTodayOrders } from '../lib/superAdmin';
import { PillTabStrip, usePillPager } from '../components/PillTabs';
import DashboardOrderCard from '../components/DashboardOrderCard';
import { OrderCardBone, usePlatformOrderSheet } from '../components/platform/PlatformOrderSheet';
import { businessStatus, filterBusinesses, filterTodayOrders, lastActivity, summarizePlatform, summarizeTodayOrders } from '../lib/platformData';

const DAYS = 30;
const initials = name => String(name || '').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || '·';
const deltaOf = (change, label) => {
  if (change == null) return null;
  const rounded = Math.round(change * 100);
  return { tone: rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat', text: `${signedPct(change)} ${label}` };
};

export function BusinessLogo({ uri, name, size = 52 }) {
  const style = { width: size, height: size, borderRadius: size / 2, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0, 0, 0, 0.08)' };
  return uri ? <SkeletonImage source={{ uri }} style={style} accessible={false} />
    : <View style={[style, s.logoFallback]}><Text style={[s.logoText, { fontSize: size * 0.34 }]}>{initials(name)}</Text></View>;
}

function BusinessRow({ row, last }) {
  const status = businessStatus(row);
  return <Pressable onPress={() => router.push({ pathname: '/negocio', params: { id: row.id } })}
    accessibilityRole="button" accessibilityHint="Abre el detalle del negocio"
    accessibilityLabel={`${row.name}.${row.subscription ? ` Suscripción: ${row.subscription.label}.` : ''} ${fmtMoney(row.revenue)} en ${DAYS} días, ${plural(row.orders, 'pedido', 'pedidos')}. Último pedido ${lastActivity(row.lastOrderAt)}.${status ? ` ${status.label}.` : ''}`}
    style={({ pressed }) => [s.row, !last && s.rowDivider, pressed && s.pressed]}>
    <BusinessLogo uri={row.logo} name={row.name} />
    <View style={s.rowText}>
      <Text style={s.rowName} numberOfLines={1}>{row.name}</Text>
      <Text style={s.rowSub} numberOfLines={1}>{row.subscription ? <Text style={{ color: CHIP[row.subscription.tone]?.fg, fontWeight: '600' }}>{row.subscription.label} · </Text> : null}{plural(row.orders, 'pedido', 'pedidos')} · {lastActivity(row.lastOrderAt)}</Text>
    </View>
    <View style={s.rowRight}>
      <Text style={s.rowValue}>{fmtCompact(row.revenue)}</Text>
      {status ? <Chip tone={status.tone} label={status.label} />
        : row.change != null ? <Text style={[s.rowDelta, { color: row.change >= 0 ? '#1E7B34' : '#C4161C' }]}>{signedPct(row.change)}</Text> : null}
    </View>
    <ChevronRight size={18} color="#C4C4C7" />
  </Pressable>;
}

const VIEWS = [{ key: 'businesses', label: 'Negocios' }, { key: 'orders', label: 'Pedidos de hoy' }];

// Negocios (solo super-admin): cómo va la plataforma hoy y en los últimos 30 días, y el
// acceso al detalle de cada negocio.
export default function PlatformScreen({ active }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef(null);
  // Vista: todos los negocios o los pedidos de hoy de toda la plataforma.
  const [view, setView] = useState('businesses');
  const { width } = useWindowDimensions();
  // Mismo menú de píldoras y deslizamiento entre vistas que el detalle del negocio y el POS.
  const pager = usePillPager({ keys: VIEWS.map(item => item.key), active: view, width, onChange: next => { setView(next); setQuery(''); } });
  const [today, setToday] = useState(null);
  const [todayLoading, setTodayLoading] = useState(true);
  const [todayError, setTodayError] = useState('');
  const orderSheet = usePlatformOrderSheet();

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    getPlatformOverview({ days: DAYS })
      .then(next => { if (live) { setData(next); setError(''); } },
        err => { if (live) setError(err?.message || 'No se pudieron cargar los negocios.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [active]);

  // Pedidos de hoy: se piden al abrir esa vista (y se renuevan al volver a ella).
  useEffect(() => {
    if (!active || view !== 'orders') return undefined;
    let live = true;
    getPlatformTodayOrders()
      .then(next => { if (live) { setToday(next); setTodayError(''); } },
        err => { if (live) setTodayError(err?.message || 'No se pudieron cargar los pedidos.'); })
      .finally(() => { if (live) setTodayLoading(false); });
    return () => { live = false; };
  }, [active, view]);

  const refresh = () => {
    setRefreshing(true);
    const overview = getPlatformOverview({ days: DAYS }, { forceRefresh: true })
      .then(next => { setData(next); setError(''); }, err => setError(err?.message || 'No se pudieron cargar los negocios.'));
    const orders = view === 'orders' ? getPlatformTodayOrders({ forceRefresh: true })
      .then(next => { setToday(next); setTodayError(''); }, err => setTodayError(err?.message || 'No se pudieron cargar los pedidos.')) : null;
    Promise.all([overview, orders]).finally(() => setRefreshing(false));
  };

  const summary = useMemo(() => summarizePlatform({ organizations: data?.organizations, orders: data?.orders, visits: data?.visits, subscriptions: data?.subscriptions, days: DAYS }), [data]);
  const rows = useMemo(() => filterBusinesses(summary.rows, query), [summary, query]);
  const { totals } = summary;
  const busy = loading && !refreshing;
  const todaySummary = useMemo(() => summarizeTodayOrders(today, data?.organizations), [today, data]);
  const todayRows = useMemo(() => filterTodayOrders(todaySummary.rows, query), [todaySummary, query]);
  const todayBusy = (todayLoading || loading) && !refreshing;
  const showOrders = view === 'orders';

  return <View style={s.container}>
    <ScreenHeader title="Negocios" action={
      <SearchButton open={searchOpen} label={showOrders ? 'Buscar pedidos' : 'Buscar negocios'} onPress={() => (searchOpen ? searchInputRef.current?.focus() : setSearchOpen(true))} />
    } />
    {searchOpen && <SearchBar value={query} onChangeText={setQuery} inputRef={searchInputRef} placeholder={showOrders ? 'Negocio, cliente o número' : 'Buscar por nombre o enlace'}
      onCancel={() => { setQuery(''); setSearchOpen(false); }} />}
    <PillTabStrip items={VIEWS} active={view} pager={pager} />
    <Animated.View style={[s.pager, { opacity: pager.opacity }]}>
    <Animated.ScrollView {...pager.pagerProps} keyboardShouldPersistTaps="handled">
      {VIEWS.map(item => <ScrollView key={item.key} style={{ width }} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
        keyboardDismissMode="on-drag" accessibilityElementsHidden={view !== item.key} importantForAccessibility={view === item.key ? 'auto' : 'no-hide-descendants'}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {error ? <Text style={s.error}>{error}</Text> : null}
      {item.key === 'orders' ? <>
        {todayError ? <Text style={s.error}>{todayError}</Text> : null}
        {!query ? <KpiRow>
          <Kpi loading={todayBusy} value={todaySummary.count.toLocaleString('es-CL')} label="Pedidos" detail={plural(todaySummary.stores, 'negocio', 'negocios')} />
          <Kpi loading={todayBusy} value={fmtCompact(todaySummary.revenue)} label="Vendido" detail="sin anulados" />
          <Kpi loading={todayBusy} value={todaySummary.open.toLocaleString('es-CL')} label="En curso" detail="sin terminar" />
        </KpiRow> : null}
        <SectionTitle>{query ? plural(todayRows.length, 'resultado', 'resultados') : 'Más recientes primero'}</SectionTitle>
        {todayBusy ? [0, 1, 2].map(index => <OrderCardBone key={index} />)
          : todayRows.length ? todayRows.map(row => <DashboardOrderCard key={row.id} order={row}
            business={{ name: row.business, logo: row.logo }} onPress={() => orderSheet.open(row, row.business)} />)
            : <View style={[s.group, s.pad]}><Empty text={query ? 'Ningún pedido coincide.' : todayError ? 'Los pedidos no están disponibles por ahora.' : 'Todavía no hay pedidos hoy.'} /></View>}
      </> : <>
      {!query ? <>
        <Hero loading={busy} label="Vendido hoy en la plataforma" value={fmtMoney(totals.todayRevenue)}
          delta={data?.ordersError ? null : deltaOf(totals.todayChange, 'vs ayer')}
          note={data?.ordersError ? 'Los pedidos no están disponibles por ahora.' : 'Sin ventas ayer para comparar.'} />
        <KpiRow>
          <Kpi loading={busy} value={totals.todayOrders.toLocaleString('es-CL')} label="Pedidos hoy"
            detail={totals.todayOrders ? `Ticket ${fmtMoney(totals.ticketToday)}` : null} />
          <Kpi loading={busy} value={`${totals.sellingToday}/${totals.activeStores}`} label="Vendieron hoy" detail="negocios activos" />
          <Kpi loading={busy} value={fmtCompact(totals.revenue)} label={`Últimos ${DAYS} días`}
            detail={totals.change == null ? null : `${signedPct(totals.change)} vs anterior`}
            detailTone={totals.change > 0.005 ? 'good' : totals.change < -0.005 ? 'bad' : undefined} />
        </KpiRow>
      </> : null}


      <SectionTitle>{query ? plural(rows.length, 'resultado', 'resultados') : `${plural(totals.stores, 'negocio', 'negocios')} · ventas ${DAYS} días`}</SectionTitle>
      <View style={s.group}>
        {busy ? [0, 1, 2, 3].map(index => <View key={index} style={[s.row, index < 3 && s.rowDivider]}>
          <Bone width={52} height={52} radius={26} />
          <View style={{ flex: 1, gap: 6 }}><Bone width="55%" height={15} /><Bone width="40%" height={12} /></View>
          <Bone width={64} height={15} />
        </View>)
          : data?.ordersError ? <View style={s.pad}><Unavailable /></View>
            : rows.length ? rows.map((row, index) => <BusinessRow key={row.id} row={row} last={index === rows.length - 1} />)
              : <View style={s.pad}><Empty text={query ? 'Ningún negocio coincide.' : 'Aún no hay negocios registrados.'} /></View>}
      </View>
      </>}
      </ScrollView>)}
    </Animated.ScrollView>
    </Animated.View>
    {orderSheet.sheet}
  </View>;
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: TAB_BAR_CLEARANCE + FLOATING_POS_CLEARANCE + 16 },
  pager: { flex: 1 },
  error: { color: '#C4161C', fontSize: 14, lineHeight: 19, marginBottom: 10 },
  group: { backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden' },
  pad: { paddingHorizontal: 18, paddingBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingHorizontal: 16, paddingVertical: 12 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  pressed: { backgroundColor: '#F6F6F4' },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: '#000' },
  rowSub: { fontSize: 14, lineHeight: 19, color: '#8E8E93', marginTop: 1, fontVariant: ['tabular-nums'] },
  rowRight: { alignItems: 'flex-end', gap: 4 },
  rowValue: { fontSize: 16, fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  rowDelta: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  logoFallback: { backgroundColor: '#E8EEFC', alignItems: 'center', justifyContent: 'center' },
  logoText: { fontWeight: '700', color: ACCENT_BLUE },
});
