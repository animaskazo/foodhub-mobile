import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from '../components/ScreenHeader';
import DateRangeFilter from '../components/DateRangeFilter';
import { useReduceMotion } from '../components/PinPad';
import { FLOATING_POS_CLEARANCE, TAB_BAR_CLEARANCE } from '../components/TabBar';
import SalesTab from '../components/reports/SalesTab';
import ProfitTab from '../components/reports/ProfitTab';
import CustomersTab from '../components/reports/CustomersTab';
import OperationTab from '../components/reports/OperationTab';
import { getMyStore } from '../lib/store';
import { getCustomerExtras, getOperationExtras, getProfitExtras, getReport, getSalesExtras, previousRangeOf } from '../lib/reports';
import { presetRange, rangeBounds, rangeLabel } from '../lib/dateRange';
import { customerIdentity, splitPeriod } from '../lib/reportData';
import { CONTROL_FILL, SCREEN_BACKGROUND } from '../lib/surfaces';

const TABS = [
  { key: 'sales', label: 'Ventas' },
  { key: 'profit', label: 'Ganancia' },
  { key: 'customers', label: 'Clientes' },
  { key: 'operation', label: 'Operación' },
];
const TAB_VIEWS = { sales: SalesTab, profit: ProfitTab, customers: CustomersTab, operation: OperationTab };

async function fetchReport(bounds, force = false) {
  const { branchIds, org } = await getMyStore(force ? { forceRefresh: true } : undefined);
  return getReport({ branchIds, organizationId: org.id, bounds }, { forceRefresh: force });
}

// Datos que solo necesita una pestaña: se piden la primera vez que se abre y quedan en caché.
async function fetchExtras(tab, { range, bounds, orders }, force = false) {
  const { branchIds, org } = await getMyStore();
  const options = { forceRefresh: force };
  const organizationId = org.id;
  if (tab === 'sales') return getSalesExtras({ organizationId, range }, options);
  if (tab === 'operation') return getOperationExtras({ organizationId }, options);
  if (tab === 'profit') {
    const productIds = (orders || []).flatMap(order => (order.order_items || []).map(item => item.product_id));
    return getProfitExtras({ organizationId, branchIds, range, previousRange: previousRangeOf(range), productIds }, options);
  }
  if (tab === 'customers') {
    const customerIds = [];
    const phones = [];
    (orders || []).forEach(order => {
      const identity = customerIdentity(order);
      if (!identity) return;
      if (order.customer_id) customerIds.push(order.customer_id);
      else if (order.customer_phone) phones.push(order.customer_phone);
    });
    return getCustomerExtras({ organizationId, branchIds, bounds, customerIds, phones }, options);
  }
  return null;
}

// Estado del paginador fuera del render (lista, desplazamiento y arrastre sobre el selector),
// igual que el selector de Pedidos.
function createPager() {
  let list = null;
  let offset = 0;
  let dragStart = 0;
  let index = 0;
  let go = null;
  return {
    attach: node => { list = node; },
    track: x => { offset = x; },
    beginDrag: () => { dragStart = offset; },
    dragTo: (dx, max) => list?.scrollToOffset({ offset: Math.max(0, Math.min(max, dragStart - dx)), animated: false }),
    dragPosition: (dx, width) => (dragStart - dx) / width,
    go: (target, width, animated) => { index = target; list?.scrollToOffset({ offset: target * width, animated }); },
    index: () => index,
    settle: target => { index = target; },
    // Lo que hace "ir a la pestaña" (se actualiza en cada render, se usa desde gestos).
    onGo: handler => { go = handler; },
    goTo: target => go?.(target),
  };
}

// Reportes: lo que el dueño mira desde el teléfono. Los pedidos del período se cargan una
// vez y los comparten las cuatro pestañas; cambiar de pestaña no recarga.
export default function ReportsScreen({ active }) {
  const reduceMotion = useReduceMotion();
  const [period, setPeriod] = useState(() => presetRange(7));
  const [tab, setTab] = useState('sales');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [extras, setExtras] = useState({});
  const requested = useRef(new Set());
  const { width } = useWindowDimensions();
  const [pager] = useState(createPager);
  const [scrollX] = useState(() => new Animated.Value(0));
  const [menuWidth, setMenuWidth] = useState(width - 32);
  const [pageHeight, setPageHeight] = useState(0);

  const range = useMemo(() => (period.days ? presetRange(period.days) : period), [period]);
  const bounds = useMemo(() => rangeBounds(range), [range]);
  const periodKey = `${range.start}:${range.end}`;
  const extrasKey = `${tab}:${periodKey}`;

  // Pedidos del período (y del anterior), al activar la pestaña o cambiar el período.
  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    fetchReport(bounds)
      .then(next => { if (live) { setData({ ...next, periodKey }); setError(''); } },
        err => { if (live) setError(err?.message || 'No se pudieron cargar los reportes.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [active, bounds, periodKey]);

  // Datos propios de la pestaña abierta, una vez por período.
  useEffect(() => {
    // Espera los pedidos del período elegido (no los del anterior, que siguen en pantalla mientras carga).
    if (!active || data?.periodKey !== periodKey || requested.current.has(extrasKey)) return;
    requested.current.add(extrasKey);
    fetchExtras(tab, { range, bounds, orders: data.orders })
      .then(result => setExtras(current => ({ ...current, [extrasKey]: result || {} })))
      .catch(err => setExtras(current => ({ ...current, [extrasKey]: { error: err?.message || 'No disponible' } })));
  }, [active, data, periodKey, extrasKey, tab, range, bounds]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const next = await fetchReport(bounds, true);
      setData({ ...next, periodKey });
      setError('');
      const result = await fetchExtras(tab, { range, bounds, orders: next.orders }, true).catch(err => ({ error: err?.message || 'No disponible' }));
      requested.current.add(extrasKey);
      setExtras(current => ({ ...current, [extrasKey]: result || {} }));
    } catch (err) {
      setError(err?.message || 'No se pudieron cargar los reportes.');
    } finally {
      setRefreshing(false);
    }
  };

  const changePeriod = next => {
    setLoading(true);
    setPeriod(next);
  };

  // Ir a una pestaña: el paginador se desliza y el indicador lo sigue.
  const goToTab = index => {
    const target = Math.max(0, Math.min(TABS.length - 1, index));
    if (TABS[target].key !== tab) Haptics.selectionAsync().catch(() => {});
    pager.go(target, width, !reduceMotion);
    setTab(TABS[target].key);
  };
  useEffect(() => { pager.onGo(goToTab); });
  // Arrastrar sobre el selector mueve las páginas 1:1, como en Pedidos.
  const selectorDrag = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderGrant: () => pager.beginDrag(),
    onPanResponderMove: (_, gesture) => pager.dragTo(gesture.dx, width * (TABS.length - 1)),
    onPanResponderRelease: (_, gesture) => {
      const position = pager.dragPosition(gesture.dx, width);
      pager.goTo(Math.abs(gesture.vx) > 0.4 ? gesture.vx < 0 ? Math.ceil(position) : Math.floor(position) : Math.round(position));
    },
    onPanResponderTerminate: () => pager.goTo(pager.index()),
  }), [pager, width]);
  useEffect(() => { pager.go(pager.index(), width, false); scrollX.setValue(pager.index() * width); }, [pager, width, scrollX]);

  const split = useMemo(() => splitPeriod(data?.orders || [], bounds), [data, bounds]);
  const busy = loading && !refreshing;

  const segment = (menuWidth - 8 - 4 * (TABS.length - 1)) / TABS.length;
  const renderPage = ({ item }) => {
    const Page = TAB_VIEWS[item.key];
    const pageExtras = extras[`${item.key}:${periodKey}`];
    return <View style={{ width, height: pageHeight || '100%' }} accessibilityElementsHidden={tab !== item.key}
      importantForAccessibility={tab === item.key ? 'auto' : 'no-hide-descendants'}>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {error ? <Text style={s.error}>{error}</Text> : null}
        <Page loading={busy} period={period} range={range} bounds={bounds}
          current={split.current} previous={split.previous} orders={data?.orders || []}
          shifts={data?.shifts || []} shiftsError={data?.shiftsError}
          extras={pageExtras} extrasLoading={!pageExtras} />
      </ScrollView>
    </View>;
  };

  return <View style={s.container}>
    <DateRangeFilter value={period} onChange={changePeriod} renderTrigger={show =>
      <ScreenHeader title="Reportes" subtitle={rangeLabel(period)} onTitlePress={show}
        titleAccessibilityLabel={`Reportes, ${rangeLabel(period)}. Cambiar período`} />} />
    <View style={s.modesScroll} onLayout={event => setMenuWidth(event.nativeEvent.layout.width)} {...selectorDrag.panHandlers}>
      <View style={s.modes} accessibilityRole="tablist">
        <Animated.View pointerEvents="none" style={[s.modeIndicator, { width: segment,
          transform: [{ translateX: scrollX.interpolate({ inputRange: [0, width * (TABS.length - 1)], outputRange: [0, (segment + 4) * (TABS.length - 1)], extrapolate: 'clamp' }) }] }]} />
        {TABS.map(({ key, label }, index) => <Pressable key={key} onPress={() => goToTab(index)}
          hitSlop={{ top: 6, bottom: 6 }} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: tab === key }}
          style={({ pressed }) => [s.mode, pressed && { opacity: 0.65 }]}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={s.modeText}>{label}</Text>
        </Pressable>)}
      </View>
    </View>
    <View style={{ flex: 1 }} onLayout={event => setPageHeight(event.nativeEvent.layout.height)}>
      <Animated.FlatList style={{ flex: 1 }} ref={node => pager.attach(node)} horizontal pagingEnabled bounces={false} directionalLockEnabled
        data={TABS} keyExtractor={item => item.key} showsHorizontalScrollIndicator={false}
        initialNumToRender={2} windowSize={3}
        extraData={{ data, extras, busy, refreshing, error, pageHeight, tab }}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: Platform.OS !== 'web', listener: event => pager.track(event.nativeEvent.contentOffset.x) })}
        scrollEventThrottle={16}
        onMomentumScrollEnd={event => {
          const index = Math.max(0, Math.min(TABS.length - 1, Math.round(event.nativeEvent.contentOffset.x / width)));
          pager.settle(index);
          if (TABS[index].key !== tab) { Haptics.selectionAsync().catch(() => {}); setTab(TABS[index].key); }
        }}
        renderItem={renderPage} />
    </View>
  </View>;
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingBottom: TAB_BAR_CLEARANCE + FLOATING_POS_CLEARANCE + 16 },
  error: { color: '#C4161C', fontSize: 14, lineHeight: 19, marginBottom: 10 },
  // Mismo selector que Pedidos: píldora de 40 pt, indicador blanco que sigue al paginador.
  modesScroll: { height: 40, marginHorizontal: 16, marginTop: 16, marginBottom: 12, flexGrow: 0, flexShrink: 0, borderRadius: 20, backgroundColor: CONTROL_FILL, overflow: 'hidden' },
  modes: { flex: 1, flexDirection: 'row', padding: 4, gap: 4 },
  modeIndicator: { position: 'absolute', left: 4, top: 4, bottom: 4, backgroundColor: '#fff', borderRadius: 16, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  mode: { borderRadius: 16, flex: 1, minWidth: 0, minHeight: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  modeText: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: '#000' },
});
