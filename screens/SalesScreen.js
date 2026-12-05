import OrderFilterSheet from '../components/OrderFilterSheet';
import { ORDER_FILTERS, orderMatchesFilter } from '../lib/orderFilters';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import ScreenHeader from '../components/ScreenHeader';
import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  Animated,
  PanResponder,
  Platform,
  AccessibilityInfo,
  useWindowDimensions,
  RefreshControl,
  TextInput,
  Pressable,
  Keyboard,
  ActivityIndicator,
  LayoutAnimation,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { ReceiptText, Search, X, Funnel } from 'lucide-react-native';
import CartSheet from './CartSheet';
import DashboardOrderCard from '../components/DashboardOrderCard';
import OrderStatusSheet from '../components/OrderStatusSheet';
import { SalesSkeleton } from '../components/Skeleton';
import { TAB_BAR_CLEARANCE } from '../components/TabBar';
import {
  getMyStore,
  getActiveOrders,
  getOrderHistory,
  peekMyStore,
  peekRecentOrders,
  fmtMoney,
  ORDER_TYPE_LABELS,
} from '../lib/store';
import { findCachedProductImage } from '../lib/pos';
import { useOrdersRealtime } from '../lib/useOrdersRealtime';
import { groupActiveOrders, ORDER_TABS, orderMatchesTab } from '../lib/orderExperience';
import { groupOrdersByMonth } from '../lib/orderGroups';

function detailDate(iso) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('es-CL', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const now = new Date();
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return `Hoy ${time}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return `Ayer ${time}`;
  return `${d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })} ${time}`;
}

// Pedidos agrupados por mes, con el monto vendido en cada grupo.
export default function SalesScreen({ active, onProfile }) {
  // Pinta caché al instante; el spinner solo aparece en la primera carga.
  const [orders, setOrders] = useState(() => {
    const s = peekMyStore();
    return (s && peekRecentOrders(s.branchIds, 150)) || [];
  });
  const [loading, setLoading] = useState(() => {
    const s = peekMyStore();
    return !(s && peekRecentOrders(s.branchIds, 150));
  });
  const [typeFilter, setTypeFilter] = useState('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterLabel = ORDER_FILTERS.find(filter => filter.id === typeFilter)?.label || 'Todos';
  const [mode, setMode] = useState('received');
  const { width } = useWindowDimensions();
  const pager = React.useRef(null);
  const selectedIndex = React.useRef(0);
  const dragOffset = React.useRef(0);
  const pagerOffset = React.useRef(0);
  const [scrollX] = useState(() => new Animated.Value(0));
  const [menuWidth, setMenuWidth] = useState(width - 32);
  const [reduceMotion, setReduceMotion] = useState(true);
  React.useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; sub.remove(); };
  }, []);
  const goToTab = useCallback(index => {
    const target = Math.max(0, Math.min(ORDER_TABS.length - 1, index));
    selectedIndex.current = target; setMode(ORDER_TABS[target].id);
    pager.current?.scrollToOffset({ offset: target * width, animated: !reduceMotion });
  }, [width, reduceMotion]);
  const selectorDrag = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderGrant: () => { dragOffset.current = pagerOffset.current; Keyboard.dismiss(); },
    onPanResponderMove: (_, gesture) => pager.current?.scrollToOffset({ offset: Math.max(0, Math.min(width * 2, dragOffset.current - gesture.dx)), animated: false }),
    onPanResponderRelease: (_, gesture) => {
      const position = (dragOffset.current - gesture.dx) / width;
      goToTab(Math.abs(gesture.vx) > 0.4 ? gesture.vx < 0 ? Math.ceil(position) : Math.floor(position) : Math.round(position));
    },
    onPanResponderTerminate: () => goToTab(selectedIndex.current),
  }), [width, goToTab]);
  React.useEffect(() => { pager.current?.scrollToOffset({ offset: selectedIndex.current * width, animated: false }); scrollX.setValue(selectedIndex.current * width); }, [width, scrollX]);
  const [prepMinutes, setPrepMinutes] = useState(() => peekMyStore()?.org?.prep_time || 0);
  const [historyCursor, setHistoryCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const requests = React.useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [statusOrder, setStatusOrder] = useState(null);
  const [error, setError] = useState('');
  const layoutConfig = reduceMotion
    ? { duration: 200, delete: { type: 'easeOut', property: 'opacity' }, create: { type: 'easeOut', property: 'opacity' } }
    : {
        duration: 380,
        update: { type: 'spring', springDamping: 1 },
        delete: { type: 'easeOut', property: 'opacity', duration: 200 },
        create: { type: 'easeOut', property: 'opacity', duration: 200 },
      };
  const animateRemoteChange = React.useRef(null);
  animateRemoteChange.current = () => LayoutAnimation.configureNext(layoutConfig);
  const profileName = peekMyStore()?.staff?.full_name || '';
  const [organizationId, setOrganizationId] = useState(() => peekMyStore()?.org?.id || null);
  // silent: recarga por Realtime, sin spinner de "tirar para refrescar" ni borrar errores visibles.
  const load = useCallback(async (force = false, { silent = false } = {}) => {
    const request = ++requests.current;
    if (!silent) setError('');
    if (force && !silent) setRefreshing(true);
    try {
      const { branchIds, org } = await getMyStore(force && !silent ? { forceRefresh: true } : undefined);
      const [open, history] = await Promise.all([
        getActiveOrders(branchIds, { forceRefresh: force }),
        getOrderHistory(branchIds, null, { forceRefresh: force }),
      ]);
      if (request !== requests.current) return;
      setPrepMinutes(org.prep_time || 0);
      setOrganizationId(org.id);
      const next = [...new Map([...history, ...open].map(order => [order.id, order])).values()];
      setOrders(current => {
        // Un cambio que llega de otro dispositivo se anima igual que uno hecho aquí.
        if (silent) {
          const before = new Map(current.map(order => [order.id, order.status]));
          if (next.some(order => before.has(order.id) && before.get(order.id) !== order.status)
            || next.some(order => !before.has(order.id))) animateRemoteChange.current?.();
        }
        return next;
      });
      setHistoryCursor(history[history.length - 1] || null);
      setHasMore(history.length === 150);
    } catch (err) {
      if (request === requests.current && !silent) setError(err.message || 'No se pudieron cargar los pedidos.');
    } finally {
      if (request === requests.current) { setLoading(false); if (!silent) setRefreshing(false); }
    }
  }, []);
  React.useEffect(() => { if (active) load(); }, [active, load]);
  // Realtime: cambios de pedidos y pagos (de esta app, del POS web, de la tienda online).
  useOrdersRealtime({ organizationId, enabled: active, onChange: () => load(true, { silent: true }) });
  React.useEffect(() => () => { requests.current += 1; }, []);

  const loadMore = async () => {
    if (loadingMore || refreshing || !hasMore || !historyCursor) return;
    const request = requests.current;
    setLoadingMore(true); setError('');
    try {
      const { branchIds } = await getMyStore();
      const history = await getOrderHistory(branchIds, historyCursor);
      if (request !== requests.current) return;
      setOrders(current => [...new Map([...current, ...history].map(order => [order.id, order])).values()]);
      setHistoryCursor(history[history.length - 1] || historyCursor);
      setHasMore(history.length === 150);
    } catch (err) { setError(err.message || 'No se pudo cargar más historial.'); }
    finally { setLoadingMore(false); }
  };

  // Cuando un pedido cambia de estado y sale de su columna, se desvanece y los de abajo
  // suben a ocupar su lugar. LayoutAnimation corre en el hilo nativo (Core Animation),
  // funciona con SectionList y no agrega dependencias nativas. Con "Reducir movimiento"
  // solo se desvanece: los de abajo se reubican sin desplazarse.
  const animateStatusChange = () => {
    LayoutAnimation.configureNext(layoutConfig);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const handleOrderUpdated = saved => {
    const previous = orders.find(order => order.id === saved.id);
    if (previous && saved.status && previous.status !== saved.status) animateStatusChange();
    requests.current += 1;
    setRefreshing(false); setLoading(false);
    setOrders(orders => orders.map(order => order.id === saved.id ? { ...order, ...saved } : order));
    setSelected(order => order?.id === saved.id ? { ...order, ...saved } : order);
  };

  const q = query.trim().toLowerCase();
  const filteredFor = tab => orders.filter(order => orderMatchesTab(order, tab) && orderMatchesFilter(order, typeFilter) && (!q ||
    String(order.order_number || '').toLowerCase().includes(q) || (order.customer_name || '').toLowerCase().includes(q)));
  const renderOrders = mode => {
    const filtered = filteredFor(mode);
    const sections = mode === 'ready' ? groupOrdersByMonth(filtered) : groupActiveOrders(filtered);
    return (<SectionList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        sections={sections}
        keyExtractor={(o) => o.id}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIcon}>
              <ReceiptText size={32} color="#8E8E93" />
            </View>
            <Text style={styles.emptyTitle}>
              {q || typeFilter !== 'all' ? 'Sin resultados' : mode === 'received' ? 'Sin pedidos recibidos' : mode === 'preparing' ? 'Sin pedidos en preparación' : mode === 'ready' ? 'Sin pedidos listos' : 'Sin pedidos finalizados'}
            </Text>
            <Text style={styles.emptySub}>
              {typeFilter !== 'all' ? `No hay pedidos de tipo ${filterLabel.toLowerCase()}${q ? ' que coincidan con tu búsqueda' : ' en este estado'}.` : q
                ? `No hay coincidencias para “${query.trim()}”.`
                : mode === 'received' ? 'Aquí aparecerán los pedidos nuevos y programados.' : mode === 'preparing' ? 'Los pedidos aparecerán aquí al iniciar su preparación.' : mode === 'ready' ? 'Aquí aparecerán los pedidos ya entregados.' : 'Los pedidos entregados, anulados y reembolsados aparecerán aquí.'}
            </Text>
          </View>
        }
        ListFooterComponent={['ready', 'history'].includes(mode) && hasMore ? <Pressable onPress={loadMore} disabled={loadingMore}
          accessibilityRole="button" accessibilityLabel="Cargar más pedidos del historial" style={styles.more}>
          {loadingMore ? <ActivityIndicator color="#111" /> : <Text style={styles.modeText}>Cargar más pedidos</Text>}
        </Pressable> : null}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionRow}>
            <Text style={styles.section}>{section.title}</Text>
            <Text style={styles.sectionSummary}>
              <Text style={styles.sectionTotal}>{fmtMoney(section.total)}</Text>
              {['ready', 'history'].includes(mode) ? ' vendidos · ' : ' en pedidos · '}{section.data.length} {section.data.length === 1 ? 'pedido' : 'pedidos'}
            </Text>
          </View>
        )}
        renderItem={({ item: o }) => (
          <DashboardOrderCard
            order={o}
            prepMinutes={prepMinutes}
            onOrderUpdated={handleOrderUpdated}
            onEditStatus={() => { Keyboard.dismiss(); setStatusOrder(o); }}
            onPress={() => setSelected(o)}
          />
        )}
      />);
  };

  if (loading) {
    return <SalesSkeleton />;
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title="Pedidos" leading={
        <Pressable style={styles.searchButton} accessibilityRole="button"
          accessibilityLabel={`Filtrar pedidos: ${filterLabel}`} accessibilityState={{ expanded: filterOpen }}
          onPress={() => { Keyboard.dismiss(); setFilterOpen(true); }}>
          <Funnel size={20} color="#737373" />
        </Pressable>
      } actionWidth={onProfile ? 88 : 44} action={<View style={styles.headerActions}>
        <Pressable style={styles.searchButton} accessibilityRole="button"
          accessibilityLabel={searchOpen ? 'Cerrar búsqueda' : 'Buscar pedidos'}
          accessibilityState={{ expanded: searchOpen }}
          onPress={() => {
            if (searchOpen) { setQuery(''); Keyboard.dismiss(); }
            setSearchOpen(value => !value);
          }}>
          {searchOpen ? <X size={20} color="#737373" /> : <Search size={20} color="#737373" />}
        </Pressable>
        {/* Vendedor: su cuenta, la caja y cerrar sesión. */}
        {onProfile && <Pressable style={styles.searchButton} onPress={onProfile} accessibilityRole="button"
          accessibilityLabel={`Mi cuenta${profileName ? `, ${profileName}` : ''}`}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{(profileName || '?').charAt(0).toUpperCase()}</Text></View>
        </Pressable>}
      </View>} />
      <View style={styles.modesScroll} onLayout={event => setMenuWidth(event.nativeEvent.layout.width)} {...selectorDrag.panHandlers}>
        <View style={styles.modes} accessibilityRole="tablist">
          <Animated.View pointerEvents="none" style={[styles.modeIndicator, { width: (menuWidth - 32) / 3,
            transform: [{ translateX: scrollX.interpolate({ inputRange: [0, width * 2], outputRange: [0, ((menuWidth - 32) / 3 + 12) * 2], extrapolate: 'clamp' }) }] }]} />
          {ORDER_TABS.map(({ id, label }, index) => <Pressable key={id} onPress={() => goToTab(index)}
            hitSlop={{ top: 6, bottom: 6 }} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: mode === id }}
            style={({ pressed }) => [styles.mode, pressed && { opacity: 0.65 }]}>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.modeText, mode === id && styles.modeTextSelected]}>{label}</Text>
          </Pressable>)}
        </View>
      </View>
      {searchOpen && <View style={styles.searchWrap}>
        <Search size={16} color="#8E8E93" />
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar por código o cliente"
          accessibilityLabel="Buscar por código o cliente"
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={Keyboard.dismiss}
          clearButtonMode="while-editing"
        />
      </View>}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Animated.FlatList style={{ flex: 1 }} ref={pager} horizontal pagingEnabled bounces={false} directionalLockEnabled
        data={ORDER_TABS} keyExtractor={tab => tab.id} showsHorizontalScrollIndicator={false}
        initialNumToRender={3} windowSize={3} extraData={{ orders, query, typeFilter, refreshing, loadingMore, hasMore }}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: Platform.OS !== 'web', listener: event => { pagerOffset.current = event.nativeEvent.contentOffset.x; } })}
        scrollEventThrottle={16} onMomentumScrollEnd={event => {
          const index = Math.max(0, Math.min(2, Math.round(event.nativeEvent.contentOffset.x / width)));
          selectedIndex.current = index; setMode(ORDER_TABS[index].id);
        }}
        renderItem={({ item }) => <View style={{ width, height: '100%' }} accessibilityElementsHidden={mode !== item.id}>{renderOrders(item.id)}</View>} />

      {filterOpen && <OrderFilterSheet value={typeFilter} onChange={setTypeFilter} onClose={() => setFilterOpen(false)} />}

      {statusOrder && <OrderStatusSheet key={`${statusOrder.id}:${statusOrder.status}`} order={statusOrder}
        onClose={() => setStatusOrder(null)} onSaved={handleOrderUpdated} />}

      <CartSheet
        visible={!!selected}
        onClose={() => setSelected(null)}
        readOnly
        order={selected}
        onOrderUpdated={handleOrderUpdated}
        lines={(selected?.order_items || []).map((it, i) => ({
          id: String(i),
          name: it.product_name,
          price: Number(it.unit_price) || 0,
          qty: it.quantity,
          image: findCachedProductImage(it.product_name),
          variantLabel: (it.order_item_variants || []).map((v) => v.variant_option_name).filter(Boolean).join(' · ') || null,
          extrasLabel: (it.order_item_ingredients || []).length > 0
            ? `+ ${(it.order_item_ingredients || []).map((e) => e.ingredient_name).filter(Boolean).join(', + ')}`
            : null,
        }))}
        title={`${selected?.order_number || selected?.id.slice(0, 6) || 'Pedido'}`}
        subtitle={
          selected
            ? [
                detailDate(selected.created_at),
                ORDER_TYPE_LABELS[selected.delivery_type] ||
                  ORDER_TYPE_LABELS[selected.order_type],
                selected.customer_name,
              ]
                .filter(Boolean)
                .join(' · ')
            : ''
        }
        totalOverride={selected ? Number(selected.total) || 0 : 0}
        subtotalOverride={selected ? Number(selected.subtotal) || 0 : 0}
        discountOverride={selected ? Number(selected.discount_amount) || 0 : 0}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  modesScroll: { height: 40, marginHorizontal: 16, marginTop: 16, marginBottom: 12, flexGrow: 0, flexShrink: 0, borderRadius: 20, backgroundColor: '#E3E3DF', overflow: 'hidden' },
  modes: { flex: 1, flexDirection: 'row', padding: 4, gap: 12 },
  modeIndicator: { position: 'absolute', left: 4, top: 4, bottom: 4, backgroundColor: '#fff', borderRadius: 16, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  mode: { borderRadius: 16, flex: 1, minWidth: 0, minHeight: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  modeText: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: '#000' }, modeTextSelected: { color: '#000' },
  more: { borderRadius: BUTTON_RADIUS,  minHeight: 48, alignItems: 'center', justifyContent: 'center', marginVertical: 12,  backgroundColor: '#fff' },
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#E3E3E0', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 14, fontWeight: '600', color: '#292929' },
  searchButton: { borderRadius: BUTTON_RADIUS,  width: 44, height: 44,  backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E3E3E8',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 38,
    marginHorizontal: 16,
    marginTop: 0,
    marginBottom: 4,
  },
  search: { flex: 1, fontSize: 16, color: '#000', height: '100%' },
  error: { color: '#FF3B30', fontSize: 13, paddingHorizontal: 16 },
  list: { paddingHorizontal: 16, paddingBottom: TAB_BAR_CLEARANCE, flexGrow: 1 },
  // Empty state a pantalla completa: ocupa el espacio libre y centra
  // icono + mensaje (§16: responde qué hay y qué hacer).
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: 32,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#E3E3E8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#000' },
  emptySub: { fontSize: 13, color: '#8E8E93', textAlign: 'center', marginTop: 6, lineHeight: 18 },
  empty: { color: '#8E8E93', fontSize: 14, textAlign: 'center', marginTop: 24 },
  sectionRow: {
    gap: 4,
    backgroundColor: SCREEN_BACKGROUND,
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 12,
  },
  section: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    color: '#111',
  },
  sectionTotal: { fontSize: 13, fontWeight: '800', color: '#000' },
  sectionSummary: { fontSize: 13, lineHeight: 20, color: '#6E6E73' },
  // Tarjetas compartidas con el dashboard, agrupadas por sección.
});
