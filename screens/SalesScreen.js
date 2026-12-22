import OrderFilterSheet from '../components/OrderFilterSheet';
import { ORDER_FILTERS, orderMatchesFilter } from '../lib/orderFilters';
import { CONTROL_FILL, SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import ScreenHeader from '../components/ScreenHeader';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  Animated,
  Easing,
  PanResponder,
  Platform,
  AccessibilityInfo,
  useWindowDimensions,
  RefreshControl,
  Pressable,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Funnel, ArrowUp, ArrowDown, Inbox, CookingPot, HandPlatter, SearchX, ChevronRight } from 'lucide-react-native';
import { ACCENT_BLUE } from '../lib/colors';
import OrderDetailSheet from '../components/OrderDetailSheet';
import DriverOrderSheet from '../components/DriverOrderSheet';
import DriverOrderCard from '../components/DriverOrderCard';
import DashboardOrderCard from '../components/DashboardOrderCard';
import OrderStatusSheet from '../components/OrderStatusSheet';
import { DriverSalesSkeleton, SalesSkeleton } from '../components/Skeleton';
import { TAB_BAR_CLEARANCE } from '../components/TabBar';
import {
  getMyStore,
  getActiveOrders,
  getDriverOrders,
  getOrderHistory,
  peekMyStore,
  peekRecentOrders,
  fmtMoney,
} from '../lib/store';
import { useOrdersRealtime } from '../lib/useOrdersRealtime';
import { subscribeOpenOrder } from '../lib/newOrderAlerts';
import OrderHighlight, { HIGHLIGHT_MS } from '../components/OrderHighlight';
import { diffOrders, mergeKeepingOlder } from '../lib/orderChanges';
import SearchBar, { SearchButton } from '../components/SearchBar';
import UserAvatar from '../components/UserAvatar';
import { useMyProfile } from '../lib/profile';
import { groupActiveOrders, ORDER_TABS, orderMatchesTab } from '../lib/orderExperience';
import { groupOrdersByMonth } from '../lib/orderGroups';
import { countActive, emptyStateFor, daySummaryText } from '../lib/emptyStates';
import { summarizeToday } from '../lib/todaySummary';
import { isAdminRole } from '../lib/roles';
import { DRIVER_TABS, driverTabOf, groupDriverReady, visibleToDriver } from '../lib/delivery';
import { PillTabStrip, usePillPager } from '../components/PillTabs';
import { peekDriverId } from '../lib/driverMode';

const EMPTY_ICONS = { received: Inbox, preparing: CookingPot, ready: HandPlatter, noResults: SearchX };

// Pedidos agrupados por mes, con el monto vendido en cada grupo.
export default function SalesScreen({ active, onProfile, driver = false }) {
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
  const searchInputRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const [statusOrder, setStatusOrder] = useState(null);
  const [error, setError] = useState('');
  // ---- Cambios que llegan por Realtime (otro dispositivo, POS web, tienda online) ----
  // Sin LayoutAnimation: en la nueva arquitectura (Fabric) junto a SectionList botaba la
  // app en Release (EXC_BAD_ACCESS en RCTMountingManager). La card nueva o actualizada
  // se marca con OrderHighlight (Animated, hilo nativo), que sí es seguro.
  const [highlights, setHighlights] = useState({});
  const [newAbove, setNewAbove] = useState({});
  const ordersRef = React.useRef([]);
  const loadedOnce = React.useRef(false);
  const listRefs = React.useRef({});
  const listOffsets = React.useRef({});
  const [tabPulse] = useState(() => Object.fromEntries(ORDER_TABS.map(tab => [tab.id, new Animated.Value(0)])));
  const modeRef = React.useRef(mode);
  modeRef.current = mode;
  const reduceRef = React.useRef(reduceMotion);
  reduceRef.current = reduceMotion;

  // El chip de la columna adonde llegó o se movió un pedido hace un pulso corto.
  const pulseTab = id => {
    const value = tabPulse[id];
    if (!value) return;
    value.setValue(0);
    Animated.sequence([
      Animated.timing(value, { toValue: 1, duration: 120, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }),
      Animated.timing(value, { toValue: 0, duration: 220, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }),
    ]).start();
  };

  const showRemoteChanges = (before, next) => {
    const { added, updated, changed } = diffOrders(before, next);
    if (!changed) return;
    const at = Date.now();
    const marks = {};
    added.forEach(order => { marks[order.id] = { kind: 'new', at }; });
    updated.forEach(order => { marks[order.id] = { kind: 'updated', at }; });
    if (Object.keys(marks).length) {
      setHighlights(current => ({ ...current, ...marks }));
      setTimeout(() => setHighlights(current => Object.fromEntries(Object.entries(current).filter(([, mark]) => Date.now() - mark.at < HIGHLIGHT_MS))), HIGHLIGHT_MS + 200);
    }
    // Columnas que recibieron algo: pulso en el chip; y si esa lista está scrolleada
    // hacia abajo, la píldora "↑ N nuevos" en vez de mover la lista bajo el dedo.
    const arrivals = {};
    [...added, ...updated].forEach(order => ORDER_TABS.forEach(tab => {
      if (orderMatchesTab(order, tab.id)) arrivals[tab.id] = (arrivals[tab.id] || 0) + 1;
    }));
    Object.keys(arrivals).forEach(id => { if (id !== modeRef.current) pulseTab(id); });
    const newIn = {};
    added.forEach(order => ORDER_TABS.forEach(tab => { if (orderMatchesTab(order, tab.id)) newIn[tab.id] = (newIn[tab.id] || 0) + 1; }));
    const above = Object.fromEntries(Object.entries(newIn).filter(([id]) => arrivalHidden(id)));
    if (Object.keys(above).length) setNewAbove(current => Object.fromEntries(ORDER_TABS.map(tab => [tab.id, (current[tab.id] || 0) + (above[tab.id] || 0)])));
    // El sonido y la vibración los da el aviso global (NewOrderBanner).
  };

  // "Listos" va del más nuevo al más antiguo (lo nuevo entra arriba); "Recibidos" y
  // "Cocina" van del más antiguo al más nuevo (lo nuevo entra abajo).
  const newestOnTop = id => id === 'ready';
  const listMetrics = React.useRef({});
  const [pagerHeight, setPagerHeight] = useState(0);
  // ¿La zona donde entra lo nuevo está fuera de la vista?
  const arrivalHidden = id => {
    const m = listMetrics.current[id] || {};
    const y = listOffsets.current[id] || 0;
    return newestOnTop(id) ? y > 120 : (m.content || 0) - y - (m.height || 0) > 120;
  };
  const scrollToArrival = id => {
    const list = listRefs.current[id]?.getScrollResponder?.();
    if (newestOnTop(id)) list?.scrollTo({ y: 0, animated: !reduceMotion });
    else list?.scrollToEnd({ animated: !reduceMotion });
    setNewAbove(current => ({ ...current, [id]: 0 }));
  };
  const profile = useMyProfile();
  const profileName = profile.name;
  const [organizationId, setOrganizationId] = useState(() => peekMyStore()?.org?.id || null);
  // silent: recarga por Realtime, sin spinner de "tirar para refrescar" ni borrar errores visibles.
  const load = useCallback(async (force = false, { silent = false } = {}) => {
    const request = ++requests.current;
    if (!silent) setError('');
    if (force && !silent) setRefreshing(true);
    try {
      const { branchIds, org } = await getMyStore(force && !silent ? { forceRefresh: true } : undefined);
      const [active, history, driverOrders] = await Promise.all([
        getActiveOrders(branchIds, { forceRefresh: force }),
        getOrderHistory(branchIds, null, { forceRefresh: force }),
        driver ? getDriverOrders(branchIds, peekDriverId(), { forceRefresh: force }) : [],
      ]);
      const open = [...active, ...driverOrders];
      if (request !== requests.current) return;
      setPrepMinutes(org.prep_time || 0);
      setOrganizationId(org.id);
      let next = [...new Map([...history, ...open].map(order => [order.id, order])).values()];
      if (silent && loadedOnce.current) {
        // Conserva lo cargado con "Cargar más" y anima lo que cambió.
        // El repartidor no usa "Cargar más": así un listo antiguo que tomó otro no queda pegado.
        if (!driver) next = mergeKeepingOlder(ordersRef.current, next, history[history.length - 1]?.created_at);
        showRemoteChanges(ordersRef.current, next);
      } else {
        setHistoryCursor(history[history.length - 1] || null);
        setHasMore(history.length === 150);
      }
      loadedOnce.current = true;
      ordersRef.current = next;
      setOrders(next);
    } catch (err) {
      if (request === requests.current && !silent) setError(err.message || 'No se pudieron cargar los pedidos.');
    } finally {
      if (request === requests.current) { setLoading(false); if (!silent) setRefreshing(false); }
    }
  }, [driver]);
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

  // Al cambiar de estado: solo confirmación háptica (ver nota de LayoutAnimation arriba).
  const animateStatusChange = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  React.useEffect(() => { ordersRef.current = orders; }, [orders]);
  // "Ver pedido" desde el aviso de pedido nuevo: abre su detalle.
  React.useEffect(() => subscribeOpenOrder(order => setSelected(order)), []);

  const handleOrderUpdated = saved => {
    const previous = orders.find(order => order.id === saved.id);
    if (previous && saved.status && previous.status !== saved.status) animateStatusChange();
    requests.current += 1;
    setRefreshing(false); setLoading(false);
    setOrders(orders => orders.map(order => order.id === saved.id ? { ...order, ...saved } : order));
    setSelected(order => order?.id === saved.id ? { ...order, ...saved } : order);
  };

  const q = query.trim().toLowerCase();
  // Repartidor: solo reparto propio libre o tomado por él, sin filtro de tipo.
  const driverId = driver ? peekDriverId() : null;
  // Repartidor: dos columnas, Listos (por entregar) y Entregados (por él).
  const [driverTab, setDriverTab] = useState('ready');
  const driverPager = usePillPager({ keys: DRIVER_TABS.map(tab => tab.key), active: driverTab, onChange: setDriverTab, width });
  const matchesType = useCallback(order => (driver ? visibleToDriver(order, driverId) : orderMatchesFilter(order, typeFilter)), [driver, driverId, typeFilter]);
  const filteredFor = tab => orders.filter(order => (driver ? driverTabOf(order, driverId) === tab : orderMatchesTab(order, tab) && matchesType(order)) && (!q ||
    String(order.order_number || '').toLowerCase().includes(q) || (order.customer_name || '').toLowerCase().includes(q)));
  // Número de pedidos activos por columna (pestañas y atajos del estado vacío).
  const tabCounts = useMemo(() => countActive(orders, matchesType), [orders, matchesType]);
  // Resumen del día: solo para administradores.
  const showDaySummary = isAdminRole(peekMyStore()?.staff?.role);
  const daySummary = useMemo(() => {
    if (!showDaySummary) return null;
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const today = orders.filter(order => new Date(order.created_at) >= start);
    return today.length ? daySummaryText(summarizeToday(today), fmtMoney) : null;
  }, [orders, showDaySummary]);
  const clearFilters = () => { setQuery(''); setTypeFilter('all'); };
  const renderEmpty = tab => {
    if (driver) {
      const ready = tab === 'ready';
      return <View style={styles.emptyWrap}>
        <Inbox size={40} color="#A1A1A6" strokeWidth={1.75} />
        <Text style={styles.emptyTitle} accessibilityRole="header">{q ? 'Sin resultados' : ready ? 'Nada por entregar' : 'Aún no entregas pedidos'}</Text>
        <Text style={styles.emptySub}>{q ? `No hay pedidos que coincidan con “${query.trim()}”.`
          : ready ? 'Los pedidos de delivery aparecen aquí cuando cocina los marca como listos.' : 'Los pedidos que entregues quedan aquí con su foto.'}</Text>
      </View>;
    }
    const empty = emptyStateFor(tab, tabCounts, { query: query.trim(), filtered: typeFilter !== 'all' });
    const Icon = EMPTY_ICONS[empty.kind] || Inbox;
    return (
      <View style={styles.emptyWrap}>
        <Icon size={40} color="#A1A1A6" strokeWidth={1.75} />
        <Text style={styles.emptyTitle} accessibilityRole="header">{empty.title}</Text>
        <Text style={styles.emptySub}>{empty.text}</Text>
        {(empty.shortcuts.length > 0 || empty.clearFilters) && <View style={styles.emptyChips}>
          {empty.shortcuts.map(shortcut => <Pressable key={shortcut.tab} accessibilityRole="button"
            accessibilityLabel={`Ver ${shortcut.label}`}
            onPress={() => goToTab(ORDER_TABS.findIndex(option => option.id === shortcut.tab))}
            style={({ pressed }) => [styles.emptyChip, pressed && { opacity: 0.6 }]}>
            <Text style={styles.emptyChipText}>{shortcut.label}</Text>
            <ChevronRight size={14} color="#8E8E93" strokeWidth={2.25} />
          </Pressable>)}
          {empty.clearFilters && <Pressable accessibilityRole="button" onPress={clearFilters}
            style={({ pressed }) => [styles.emptyChip, pressed && { opacity: 0.6 }]}>
            <Text style={styles.emptyChipText}>Quitar filtros</Text>
          </Pressable>}
        </View>}
        {!empty.clearFilters && daySummary && <Text style={styles.emptyDay}>{daySummary}</Text>}
      </View>
    );
  };
  const renderOrders = mode => {
    const filtered = filteredFor(mode);
    // Repartidor: solo pedidos listos por entregar, agrupados como pedidos activos.
    // Repartidor: Listos en "En camino" y "Por tomar"; Entregados por mes.
    const sections = driver
      ? (mode === 'delivered' ? groupOrdersByMonth(filtered) : groupDriverReady(filtered, driverId))
      : mode === 'ready' ? groupOrdersByMonth(filtered) : groupActiveOrders(filtered);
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
        ListEmptyComponent={renderEmpty(mode)}
        ListFooterComponent={!driver && ['ready', 'history'].includes(mode) && hasMore ? <Pressable onPress={loadMore} disabled={loadingMore}
          accessibilityRole="button" accessibilityLabel="Cargar más pedidos del historial" style={styles.more}>
          {loadingMore ? <ActivityIndicator color="#111" /> : <Text style={styles.modeText}>Cargar más pedidos</Text>}
        </Pressable> : null}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionRow}>
            <Text style={styles.section}>{section.title}</Text>
            <Text style={styles.sectionSummary}>
              {/* El repartidor no ve montos. */}
              {!driver && <Text style={styles.sectionTotal}>{fmtMoney(section.total)}</Text>}
              {driver ? '' : ['ready', 'history'].includes(mode) ? ' vendidos · ' : ' en pedidos · '}{section.data.length} {section.data.length === 1 ? 'pedido' : 'pedidos'}
            </Text>
          </View>
        )}
        ref={ref => { listRefs.current[mode] = ref; }}
        onScroll={event => {
          const y = event.nativeEvent.contentOffset.y;
          listOffsets.current[mode] = y;
          if (newAbove[mode] && !arrivalHidden(mode)) setNewAbove(current => ({ ...current, [mode]: 0 }));
        }}
        onLayout={event => { listMetrics.current[mode] = { ...listMetrics.current[mode], height: event.nativeEvent.layout.height }; }}
        onContentSizeChange={(_, height) => { listMetrics.current[mode] = { ...listMetrics.current[mode], content: height }; }}
        scrollEventThrottle={64}
        renderItem={({ item: o }) => (
          <OrderHighlight kind={highlights[o.id]?.kind} at={highlights[o.id]?.at} reduceMotion={reduceMotion} from={newestOnTop(mode) ? 'top' : 'bottom'}>
          {driver ? <DriverOrderCard order={o} driverId={driverId} onOrderUpdated={handleOrderUpdated} onPress={() => setSelected(o)} /> : <DashboardOrderCard
            order={o}
            prepMinutes={prepMinutes}
            onOrderUpdated={handleOrderUpdated}
            onEditStatus={() => { Keyboard.dismiss(); setStatusOrder(o); }}
            onPress={() => setSelected(o)}
          />}
          </OrderHighlight>
        )}
      />);
  };

  if (loading) {
    return driver ? <DriverSalesSkeleton /> : <SalesSkeleton />;
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title={driver ? 'Delivery' : 'Pedidos'} leading={driver ? null :
        <Pressable style={styles.searchButton} accessibilityRole="button"
          accessibilityLabel={`Filtrar pedidos: ${filterLabel}`} accessibilityState={{ expanded: filterOpen }}
          onPress={() => { Keyboard.dismiss(); setFilterOpen(true); }}>
          <Funnel size={20} color="#737373" />
        </Pressable>
      } actionWidth={onProfile ? 88 : 44} action={<View style={styles.headerActions}>
        <SearchButton open={searchOpen} label="Buscar pedidos" onPress={() => (searchOpen ? searchInputRef.current?.focus() : setSearchOpen(true))} />
        {/* Vendedor: su cuenta, la caja y cerrar sesión. */}
        {onProfile && <Pressable style={styles.searchButton} onPress={onProfile} accessibilityRole="button"
          accessibilityLabel={`Mi cuenta${profileName ? `, ${profileName}` : ''}`}>
          <UserAvatar url={profile.url} name={profileName} size={30} />
        </Pressable>}
      </View>} />
      {searchOpen && <SearchBar value={query} onChangeText={setQuery} inputRef={searchInputRef} placeholder="Buscar por código o cliente"
        onCancel={() => { setQuery(''); setSearchOpen(false); }} />}
      {driver ? <>
        <PillTabStrip items={DRIVER_TABS} active={driverTab} pager={driverPager} />
        <Animated.View style={[styles.driverList, { opacity: driverPager.opacity }]}>
          <Animated.ScrollView {...driverPager.pagerProps} keyboardShouldPersistTaps="handled">
            {DRIVER_TABS.map(tab => <View key={tab.key} style={{ width }} accessibilityElementsHidden={driverTab !== tab.key}
              importantForAccessibility={driverTab === tab.key ? 'auto' : 'no-hide-descendants'}>{renderOrders(tab.key)}</View>)}
          </Animated.ScrollView>
        </Animated.View>
      </> : <>
      <View style={styles.modesScroll} onLayout={event => setMenuWidth(event.nativeEvent.layout.width)} {...selectorDrag.panHandlers}>
        <View style={styles.modes} accessibilityRole="tablist">
          <Animated.View pointerEvents="none" style={[styles.modeIndicator, { width: (menuWidth - 16) / 3,
            transform: [{ translateX: scrollX.interpolate({ inputRange: [0, width * 2], outputRange: [0, ((menuWidth - 16) / 3 + 4) * 2], extrapolate: 'clamp' }) }] }]} />
          {ORDER_TABS.map(({ id, label }, index) => <Pressable key={id} onPress={() => goToTab(index)}
            hitSlop={{ top: 6, bottom: 6 }} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: mode === id }}
            accessibilityValue={{ text: `${tabCounts[id] ?? 0} pedidos` }}
            style={({ pressed }) => [styles.mode, pressed && { opacity: 0.65 }]}>
            <Animated.Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.modeText, styles.modeLabel, mode === id && styles.modeTextSelected,
              reduceMotion ? { opacity: tabPulse[id].interpolate({ inputRange: [0, 1], outputRange: [1, 0.45] }) }
                : { transform: [{ scale: tabPulse[id].interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] }]}>{label}</Animated.Text>
            <View style={[styles.modeCount, tabCounts[id] > 0 && (mode === id ? styles.modeCountSelected : styles.modeCountActive)]}>
              <Text style={[styles.modeCountText, tabCounts[id] > 0 && mode === id && { color: '#fff' }, !tabCounts[id] && { color: '#8E8E93' }]}>{tabCounts[id] ?? 0}</Text>
            </View>
          </Pressable>)}
        </View>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={{ flex: 1 }} onLayout={event => setPagerHeight(event.nativeEvent.layout.height)}>
      <Animated.FlatList style={{ flex: 1 }} ref={pager} horizontal pagingEnabled bounces={false} directionalLockEnabled
        data={ORDER_TABS} keyExtractor={tab => tab.id} showsHorizontalScrollIndicator={false}
        initialNumToRender={3} windowSize={3} extraData={{ orders, query, typeFilter, refreshing, loadingMore, hasMore, highlights, newAbove, pagerHeight }}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: Platform.OS !== 'web', listener: event => { pagerOffset.current = event.nativeEvent.contentOffset.x; } })}
        scrollEventThrottle={16} onMomentumScrollEnd={event => {
          const index = Math.max(0, Math.min(2, Math.round(event.nativeEvent.contentOffset.x / width)));
          selectedIndex.current = index; setMode(ORDER_TABS[index].id);
        }}
        renderItem={({ item }) => <View style={{ width, height: pagerHeight || '100%' }} accessibilityElementsHidden={mode !== item.id}>{renderOrders(item.id)}</View>} />
      {newAbove[mode] > 0 && <NewOrdersPill count={newAbove[mode]} up={newestOnTop(mode)} reduceMotion={reduceMotion} onPress={() => scrollToArrival(mode)} />}
      </View>
      </>}

      {filterOpen && <OrderFilterSheet value={typeFilter} onChange={setTypeFilter} onClose={() => setFilterOpen(false)} />}

      {statusOrder && <OrderStatusSheet key={`${statusOrder.id}:${statusOrder.status}`} order={statusOrder}
        onClose={() => setStatusOrder(null)} onSaved={handleOrderUpdated} />}

      {driver ? <DriverOrderSheet order={selected} onClose={() => setSelected(null)} onOrderUpdated={handleOrderUpdated} />
        : <OrderDetailSheet order={selected} onClose={() => setSelected(null)} onOrderUpdated={handleOrderUpdated} />}
    </View>
  );
}

// "↑/↓ N pedidos nuevos": llegó un pedido fuera de la vista; no se mueve la lista bajo
// el dedo. Entra desde arriba (250 ms, ease-out); con Reducir movimiento, fundido.
function NewOrdersPill({ count, up, reduceMotion, onPress }) {
  const enter = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 250, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }).start();
  }, [enter]);
  const label = count === 1 ? '1 pedido nuevo' : `${count} pedidos nuevos`;
  const Arrow = up ? ArrowUp : ArrowDown;
  return <Animated.View pointerEvents="box-none" style={[styles.pillWrap, up ? styles.pillTop : styles.pillBottom, { opacity: enter,
    transform: reduceMotion ? [] : [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [up ? -10 : 10, 0] }) }] }]}>
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}. ${up ? 'Ir arriba' : 'Ir abajo'}`}
      style={({ pressed }) => [styles.pill, pressed && { opacity: 0.8 }]}>
      <Arrow size={15} color="#fff" strokeWidth={2.4} />
      <Text style={styles.pillText}>{label}</Text>
    </Pressable>
  </Animated.View>;
}

const styles = StyleSheet.create({
  pillWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pillTop: { top: 10 },
  pillBottom: { bottom: TAB_BAR_CLEARANCE + 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: ACCENT_BLUE,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  pillText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  modesScroll: { height: 40, marginHorizontal: 16, marginTop: 16, marginBottom: 12, flexGrow: 0, flexShrink: 0, borderRadius: 20, backgroundColor: CONTROL_FILL, overflow: 'hidden' },
  // Segmentos pegados (gap 4): cada pestaña tiene el ancho del indicador blanco,
  // así la etiqueta y su número quedan siempre dentro del foco.
  modes: { flex: 1, flexDirection: 'row', padding: 4, gap: 4 },
  modeIndicator: { position: 'absolute', left: 4, top: 4, bottom: 4, backgroundColor: '#fff', borderRadius: 16, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  mode: { borderRadius: 16, flex: 1, minWidth: 0, minHeight: 32, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  modeLabel: { flexShrink: 1 },
  modeCount: { flexShrink: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  modeCountActive: { backgroundColor: '#D1D1CC' }, modeCountSelected: { backgroundColor: '#1C1C1E' },
  modeCountText: { fontSize: 11, lineHeight: 13, fontWeight: '700', color: '#1C1C1E', fontVariant: ['tabular-nums'] },
  modeText: { fontSize: 12, lineHeight: 15, fontWeight: '600', color: '#000' }, modeTextSelected: { color: '#000' },
  more: { borderRadius: BUTTON_RADIUS,  minHeight: 48, alignItems: 'center', justifyContent: 'center', marginVertical: 12,  backgroundColor: '#fff' },
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  driverList: { flex: 1 },
  searchButton: { borderRadius: BUTTON_RADIUS,  width: 44, height: 44,  backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  error: { color: '#FF3B30', fontSize: 13, paddingHorizontal: 16 },
  list: { paddingHorizontal: 16, paddingBottom: TAB_BAR_CLEARANCE, flexGrow: 1 },
  // Empty state a pantalla completa: ocupa el espacio libre y centra
  // icono + mensaje (§16: responde qué hay y qué hacer).
  // Estado vacío centrado verticalmente en el espacio libre de la columna.
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 19, lineHeight: 24, fontWeight: '600', color: '#1C1C1E', marginTop: 12, textAlign: 'center' },
  emptySub: { fontSize: 15, lineHeight: 21, color: '#6E6E73', textAlign: 'center', marginTop: 6, maxWidth: 290 },
  emptyChips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 16 },
  emptyChip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 14, paddingRight: 12, borderRadius: 18, backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: '#D8D8D4' },
  emptyChipText: { fontSize: 14, fontWeight: '500', color: '#1C1C1E' },
  emptyDay: { fontSize: 13, color: '#6E6E73', marginTop: 22, fontVariant: ['tabular-nums'] },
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
