import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { CONTROL_FILL, SCREEN_BACKGROUND } from '../lib/surfaces';
import { getPlatformOverview } from '../lib/superAdmin';
import { SUBSCRIPTION_GROUPS, businessStatus, countSubscriptionGroups, filterBusinesses, lastActivity, summarizePlatform } from '../lib/platformData';
import * as Haptics from 'expo-haptics';

const DAYS = 30;
const initials = name => String(name || '').trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || '·';
const deltaOf = (change, label) => {
  if (change == null) return null;
  const rounded = Math.round(change * 100);
  return { tone: rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat', text: `${signedPct(change)} ${label}` };
};

export function BusinessLogo({ uri, name, size = 44 }) {
  const style = { width: size, height: size, borderRadius: size * 0.27 };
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

// Negocios (solo super-admin): cómo va la plataforma hoy y en los últimos 30 días, y el
// acceso al detalle de cada negocio.
export default function PlatformScreen({ active }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // Filtro por estado de la suscripción (null = todos).
  const [group, setGroup] = useState(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    getPlatformOverview({ days: DAYS })
      .then(next => { if (live) { setData(next); setError(''); } },
        err => { if (live) setError(err?.message || 'No se pudieron cargar los negocios.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [active]);

  const refresh = () => {
    setRefreshing(true);
    getPlatformOverview({ days: DAYS }, { forceRefresh: true })
      .then(next => { setData(next); setError(''); }, err => setError(err?.message || 'No se pudieron cargar los negocios.'))
      .finally(() => setRefreshing(false));
  };

  const summary = useMemo(() => summarizePlatform({ organizations: data?.organizations, orders: data?.orders, visits: data?.visits, subscriptions: data?.subscriptions, days: DAYS }), [data]);
  const counts = useMemo(() => countSubscriptionGroups(summary.rows), [summary]);
  const rows = useMemo(() => filterBusinesses(summary.rows, query).filter(row => !group || row.subscription?.group === group), [summary, query, group]);
  const { totals } = summary;
  const busy = loading && !refreshing;

  return <View style={s.container}>
    <ScreenHeader title="Negocios" action={
      <SearchButton open={searchOpen} label="Buscar negocios" onPress={() => (searchOpen ? searchInputRef.current?.focus() : setSearchOpen(true))} />
    } />
    {searchOpen && <SearchBar value={query} onChangeText={setQuery} inputRef={searchInputRef} placeholder="Buscar por nombre o enlace"
      onCancel={() => { setQuery(''); setSearchOpen(false); }} />}
    <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false} keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {error ? <Text style={s.error}>{error}</Text> : null}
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

      {data?.subscriptions && !busy ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filters} contentContainerStyle={s.filtersContent}>
        {[{ key: null, label: 'Todos', count: totals.stores }, ...SUBSCRIPTION_GROUPS.map(item => ({ ...item, count: counts[item.key] })).filter(item => item.count)].map(item => {
          const selected = group === item.key;
          return <Pressable key={item.key || 'all'} accessibilityRole="button" accessibilityState={{ selected }}
            accessibilityLabel={`${item.label}, ${plural(item.count, 'negocio', 'negocios')}`}
            onPress={() => { Haptics.selectionAsync().catch(() => {}); setGroup(selected ? null : item.key); }}
            style={({ pressed }) => [s.filter, selected && s.filterSelected, pressed && { opacity: 0.7 }]}>
            <Text style={[s.filterText, selected && s.filterTextSelected]}>{item.label}</Text>
            <Text style={[s.filterCount, selected && s.filterTextSelected]}>{item.count}</Text>
          </Pressable>;
        })}
      </ScrollView> : null}

      <SectionTitle>{query ? plural(rows.length, 'resultado', 'resultados') : group ? `${SUBSCRIPTION_GROUPS.find(item => item.key === group)?.label} · ${plural(rows.length, 'negocio', 'negocios')}` : `${plural(totals.stores, 'negocio', 'negocios')} · ventas ${DAYS} días`}</SectionTitle>
      <View style={s.group}>
        {busy ? [0, 1, 2, 3].map(index => <View key={index} style={[s.row, index < 3 && s.rowDivider]}>
          <Bone width={44} height={44} radius={12} />
          <View style={{ flex: 1, gap: 6 }}><Bone width="55%" height={15} /><Bone width="40%" height={12} /></View>
          <Bone width={64} height={15} />
        </View>)
          : data?.ordersError ? <View style={s.pad}><Unavailable /></View>
            : rows.length ? rows.map((row, index) => <BusinessRow key={row.id} row={row} last={index === rows.length - 1} />)
              : <View style={s.pad}><Empty text={query || group ? 'Ningún negocio coincide.' : 'Aún no hay negocios registrados.'} /></View>}
      </View>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: TAB_BAR_CLEARANCE + FLOATING_POS_CLEARANCE + 16 },
  filters: { marginHorizontal: -16, marginBottom: 2 },
  filtersContent: { paddingHorizontal: 16, gap: 8 },
  filter: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: CONTROL_FILL },
  filterSelected: { backgroundColor: '#000' },
  filterText: { fontSize: 15, fontWeight: '600', color: '#000' },
  filterCount: { fontSize: 15, fontWeight: '500', color: '#8E8E93', fontVariant: ['tabular-nums'] },
  filterTextSelected: { color: '#fff' },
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
