import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import DateRangeFilter from '../components/DateRangeFilter';
import SegmentedControl from '../components/SegmentedControl';
import { useReduceMotion } from '../components/PinPad';
import { FLOATING_POS_CLEARANCE, TAB_BAR_CLEARANCE } from '../components/TabBar';
import SalesTab from '../components/reports/SalesTab';
import ProfitTab from '../components/reports/ProfitTab';
import CustomersTab from '../components/reports/CustomersTab';
import OperationTab from '../components/reports/OperationTab';
import { getMyStore } from '../lib/store';
import { getCustomerExtras, getOperationExtras, getProfitExtras, getReport, getSalesExtras, previousRangeOf } from '../lib/reports';
import { presetRange, rangeBounds } from '../lib/dateRange';
import { customerIdentity, splitPeriod } from '../lib/reportData';
import { SCREEN_BACKGROUND } from '../lib/surfaces';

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
  const [fade] = useState(() => new Animated.Value(1));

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

  // Cambio de pestaña: el contenido nuevo entra con un fundido corto (sin desplazamiento).
  useEffect(() => {
    if (reduceMotion) return;
    fade.setValue(0.001);
    Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [tab, fade, reduceMotion]);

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

  const split = useMemo(() => splitPeriod(data?.orders || [], bounds), [data, bounds]);
  const busy = loading && !refreshing;
  const tabExtras = extras[extrasKey];
  const View_ = TAB_VIEWS[tab];

  return <View style={s.container}>
    <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <View style={s.header}>
        <Text style={s.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>Reportes</Text>
        <DateRangeFilter value={period} onChange={changePeriod} />
      </View>
      <SegmentedControl options={TABS} value={tab} onChange={setTab} reduceMotion={reduceMotion} style={s.segmented} />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Animated.View style={{ opacity: fade }}>
        <View_ loading={busy} period={period} range={range} bounds={bounds}
          current={split.current} previous={split.previous} orders={data?.orders || []}
          shifts={data?.shifts || []} shiftsError={data?.shiftsError}
          extras={tabExtras} extrasLoading={!tabExtras} />
      </Animated.View>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingBottom: TAB_BAR_CLEARANCE + FLOATING_POS_CLEARANCE + 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 12, marginBottom: 14 },
  title: { flex: 1, fontSize: 34, lineHeight: 41, fontWeight: '800', color: '#000', letterSpacing: -0.9 },
  segmented: { marginBottom: 14 },
  error: { color: '#C4161C', fontSize: 14, lineHeight: 19, marginBottom: 10 },
});
