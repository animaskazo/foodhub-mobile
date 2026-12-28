import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { savedLineDiscount } from '../lib/cart';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import Image from '../components/SkeletonImage';
import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Platform,
  RefreshControl,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReceiptText, RotateCw } from 'lucide-react-native';
import { supabase } from '../lib/supabase';
import { TAB_BAR_CLEARANCE } from '../components/TabBar';
import {
  getMyStore,
  getDashboardPeriod,
  getStoreVisits,
  updateStorePrepTime,
  peekMyStore,
  clearStoreCache,
  STATUS_LABELS,
} from '../lib/store';
import { summarizePaymentMethods } from '../lib/paymentSummary';
import { findCachedProductImage } from '../lib/pos';
import CartSheet from './CartSheet';
import DashboardOrderCard from '../components/DashboardOrderCard';
import TiltLogo from '../components/TiltLogo';
import OrderStatusSheet from '../components/OrderStatusSheet';
import BusinessProfile from '../components/BusinessProfile';
import StoreCover, { COVER_HEIGHT } from '../components/StoreCover';
import DateRangeFilter from '../components/DateRangeFilter';
import { presetRange, rangeBounds, summarizePeriod } from '../lib/dateRange';
import { Bone, SkeletonSlot, DashboardOrderCardPlaceholder } from '../components/Skeleton';
import { summarizeChannels, summarizeHours, summarizeSalesSeries, withPreviousRevenue } from '../components/DashboardAnalytics';
import SalesBreakdownCard from '../components/SalesBreakdownCard';
import SalesSummaryCard from '../components/SalesSummaryCard';

export default function DashboardScreen({ onLogout, onSell, storeName, storeLogo, active }) {
  const insets = useSafeAreaInsets();
  const coverHeight = COVER_HEIGHT + insets.top;
  const [period, setPeriod] = useState(() => presetRange(7));
  const [summary, setSummary] = useState({ revenue: 0, count: 0, ticket: 0 });
  const [visits, setVisits] = useState(0);
  const [yesterday, setYesterday] = useState(0);
  const [recent, setRecent] = useState([]);
  const [periodOrders, setPeriodOrders] = useState([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [loading, setLoading] = useState(true);
  const [periodLoading, setPeriodLoading] = useState(false);
  const request = React.useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [statusOrder, setStatusOrder] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [prepTime, setPrepTime] = useState(() => peekMyStore()?.org?.prep_time ?? 0);
  const [coverUrl, setCoverUrl] = useState(() => peekMyStore()?.org?.cover_url || null);
  const [coverVisible, setCoverVisible] = useState(true);
  const [logoVisible, setLogoVisible] = useState(true);
  const [scrollY] = useState(() => new Animated.Value(0));
  const load = useCallback(async (force = false) => {
    const id = ++request.current;
    const selectedPeriod = period.days ? presetRange(period.days) : period;
    setError('');
    if (force) setRefreshing(true);
    try {
      const { branchIds, org } = await getMyStore(force ? { forceRefresh: true } : undefined);
      if (id !== request.current) return;
      setCoverUrl(org.cover_url || null);
      setPrepTime(org.prep_time ?? 0);
      const selectedBounds = rangeBounds(selectedPeriod);
      // Período elegido + el anterior (para la comparación); las tendencias usan solo el elegido.
      const [data, visitCount] = await Promise.all([
        getDashboardPeriod(branchIds, selectedBounds, { forceRefresh: force }),
        getStoreVisits(org.id, selectedPeriod, { forceRefresh: force }),
      ]);
      if (id !== request.current) return;
      const d = summarizePeriod(data.orders, selectedPeriod);
      setSummary(d.summary);
      setVisits(visitCount);
      setYesterday(d.previous);
      setRecent(data.recent);
      setPeriodOrders(data.orders);
      setTotalOrders(d.totalOrders);
    } catch (err) {
      if (id === request.current) setError(err.message || 'No se pudo cargar el resumen.');
    } finally {
      if (id === request.current) {
        setLoading(false); setRefreshing(false); setPeriodLoading(false);
      }
    }
  }, [period]);

  React.useEffect(() => {
    if (active) load();
    return () => { request.current += 1; };
  }, [active, load]);

  function changePeriod(next) {
    request.current += 1;
    setPeriodLoading(true);
    setRefreshing(false);
    setPeriod(next);
  }

  const handleLogout = async () => {
    clearStoreCache();
    await supabase.auth.signOut();
    onLogout();
  };

  const handleOrderUpdated = saved => {
    setRecent(orders => orders.map(order => order.id === saved.id ? { ...order, ...saved } : order));
    setSelected(order => order?.id === saved.id ? { ...order, ...saved } : order);
    load();
  };

  const contentLoading = loading || periodLoading || refreshing;
  const analytics = useMemo(() => {
    const selectedPeriod = period.days ? presetRange(period.days) : period;
    const bounds = rangeBounds(selectedPeriod);
    const between = (from, to) => periodOrders.filter(order => {
      const createdAt = Date.parse(order.created_at);
      return createdAt >= Date.parse(from) && createdAt < Date.parse(to);
    });
    const currentOrders = between(bounds.start, bounds.end);
    const previousOrders = between(bounds.previousStart, bounds.start);
    return {
      channels: withPreviousRevenue(summarizeChannels(currentOrders), summarizeChannels(previousOrders)),
      paymentMethods: withPreviousRevenue(summarizePaymentMethods(currentOrders), summarizePaymentMethods(previousOrders)),
      hours: summarizeHours(currentOrders),
      // Tendencia del período elegido para la tarjeta de resumen (hasta 31 puntos).
      trend: summarizeSalesSeries(currentOrders, selectedPeriod, 31),
      range: selectedPeriod,
    };
  }, [period, periodOrders]);

  return (
    <>
      {active && <StatusBar style={coverVisible ? "light" : "dark"} />}
      <Animated.ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: Platform.OS !== 'web',
          listener: (event) => {
            const offset = event.nativeEvent.contentOffset.y;
            setCoverVisible(offset < coverHeight - insets.top);
            setLogoVisible(offset < coverHeight + 12);
          },
        })}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        alwaysBounceVertical
        removeClippedSubviews={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor="transparent"
            colors={['#fff']}
            progressBackgroundColor="#1C1C1E"
            progressViewOffset={insets.top + 8}
          />
        }
      >
      <View style={styles.brandHeader}>
      <SkeletonSlot loading={loading}>
        <StoreCover height={coverHeight} scrollY={scrollY} uri={coverUrl} active={active && coverVisible && !profileOpen && !selected} />
      </SkeletonSlot>
      <View style={styles.header} pointerEvents="box-none">
        <SkeletonSlot loading={loading} placeholder={<Bone width={68} height={68} radius={34} />}>
        <TiltLogo active={active && logoVisible && !loading && !profileOpen && !selected} accessibilityLabel={`Logo de ${storeName || 'tu negocio'}`}>
        {storeLogo ? (
          <Image source={{ uri: storeLogo }} style={styles.avatar} />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.avatarText}>
              {(storeName || 'M').charAt(0).toUpperCase()}
            </Text>
          </View>
        )}
        </TiltLogo>
        </SkeletonSlot>
        <TouchableOpacity onPress={() => setProfileOpen(true)} style={styles.profile} activeOpacity={0.7}
          accessibilityRole="button" accessibilityLabel="Ver perfil del negocio">
          <Text style={styles.profileLabel}>Perfil</Text>
        </TouchableOpacity>
      </View>
      </View>
        <View style={styles.headerText}>
          <SkeletonSlot loading={loading} style={{ flex: 1, minWidth: 0 }} placeholder={<Bone width="75%" height={24} style={{ marginTop: 5 }} />}>
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{storeName || 'Mi local'}</Text>
          </SkeletonSlot>
          <DateRangeFilter value={period} onChange={changePeriod} />
        </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <>

      <SalesSummaryCard
        label={period.days === 1 ? 'Vendido hoy' : 'Ventas del período'}
        revenue={summary.revenue}
        previous={yesterday}
        previousLabel={period.days === 1 ? 'vs ayer' : 'vs período anterior'}
        orders={totalOrders}
        ticket={summary.ticket}
        visits={visits}
        series={analytics.trend}
        range={analytics.range}
        loading={contentLoading}
      />
      <Text style={styles.statisticsTitle} accessibilityRole="header">Estadísticas</Text>
      <SalesBreakdownCard channels={analytics.channels} methods={analytics.paymentMethods} hours={analytics.hours} loading={contentLoading} />
      <View style={styles.filterRow}>
        <SkeletonSlot loading={contentLoading} style={{ flex: 1 }} placeholder={<Bone width={138} height={23} style={{ marginTop: 3 }} />}>
        <Text style={styles.section} numberOfLines={1}>
          {contentLoading ? 'Pedidos' : `${totalOrders} ${totalOrders === 1 ? 'Pedido' : 'Pedidos'}`}
        </Text>
        </SkeletonSlot>
      </View>

      {!error && <>
      {!contentLoading && recent.length === 0 ? (
        <View style={styles.emptyWrap}>
          <View style={styles.emptyIcon}>
            <ReceiptText size={30} color="#000" />
          </View>
          <Text style={styles.emptyTitle}>Sin pedidos en este período</Text>
          <TouchableOpacity
            style={styles.emptyCta}
            onPress={onSell}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Registrar una venta"
          >
            <Text style={styles.emptyCtaText}>Registrar una venta</Text>
          </TouchableOpacity>
        </View>
      ) : (
      <>
        {(contentLoading && !recent.length
          ? Array.from({ length: 4 }, (_, i) => ({ id: `loading-${i}`, created_at: new Date().toISOString(), total: 0, status: 'confirmed' }))
          : recent).map((o) => (
          <SkeletonSlot key={o.id} loading={contentLoading} placeholder={<DashboardOrderCardPlaceholder order={o} prepMinutes={prepTime} />}>
          <DashboardOrderCard
            key={o.id}
            order={o}
            prepMinutes={prepTime}
            onOrderUpdated={handleOrderUpdated}
            onEditStatus={() => setStatusOrder(o)}
            onPress={() => { if (!contentLoading) setSelected(o); }}
          />
          </SkeletonSlot>
        ))}
      </>
      )}
      </>}
      </>
      </Animated.ScrollView>

      {Platform.OS === 'ios' && (
        <Animated.View
          pointerEvents="none"
          style={[styles.refreshOverlay, {
            top: insets.top + 8,
            opacity: refreshing ? 1 : scrollY.interpolate({
              inputRange: [-65, -12, 0], outputRange: [1, 0, 0], extrapolate: 'clamp',
            }),
          }]}
        >
          {refreshing ? <ActivityIndicator color="#fff" size="small" accessibilityLabel="Actualizando resumen" /> : (
            <Animated.View style={{ transform: [{ rotate: scrollY.interpolate({
              inputRange: [-90, 0], outputRange: ['180deg', '0deg'], extrapolate: 'clamp',
            }) }] }}>
              <RotateCw size={20} color="#fff" />
            </Animated.View>
          )}
        </Animated.View>
      )}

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
          ...savedLineDiscount(it),
          image: findCachedProductImage(it.product_name),
        }))}
        title={`Pedido #${selected?.order_number || selected?.id.slice(0, 6) || ''}`}
        subtitle={
          selected
            ? [
                new Date(selected.created_at).toLocaleTimeString('es-CL', {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
                STATUS_LABELS[selected.status],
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

      <BusinessProfile
        visible={profileOpen}
        onClose={() => setProfileOpen(false)}
        onLogout={handleLogout}
        prepTime={prepTime}
        onSavePrepTime={async minutes => {
          const saved = await updateStorePrepTime(minutes);
          setPrepTime(saved);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { padding: 16, paddingBottom: TAB_BAR_CLEARANCE, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  refreshOverlay: {
    position: 'absolute',
    alignSelf: 'center',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  brandHeader: {
    marginHorizontal: -16,
    marginTop: -16,
    paddingBottom: 12,
    marginBottom: 8,
    backgroundColor: SCREEN_BACKGROUND,
  },
  header: { position: 'absolute', left: 20, right: 16, bottom: 0, zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 4,
    borderColor: '#fff',
    backgroundColor: '#fff',

  },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#E3E3E8' },
  avatarText: { fontSize: 30, fontWeight: '800', color: '#000' },
  headerText: { flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0, minHeight: 44, marginLeft: 4, marginBottom: 16 },
  title: { lineHeight: 34, fontSize: 28, fontWeight: '700', color: '#1C1C1E', letterSpacing: -1 },
  profile: { borderRadius: BUTTON_RADIUS,
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: 4,
    marginBottom: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileLabel: { color: '#fff', fontSize: 14, fontWeight: '600' },
  error: { color: '#FF3B30', fontSize: 13, marginBottom: 12 },
  // Hero claro para equilibrar el header oscuro (Square: alto
  // contraste negro/blanco, superficies planas, sin degradados).
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 },
  statisticsTitle: { fontSize: 24, lineHeight: 29, fontWeight: '600', color: '#000', marginBottom: 16 },
  section: { fontSize: 24, lineHeight: 29, fontWeight: '600', color: '#000', marginLeft: 0 },
  empty: { padding: 16, paddingLeft: 0, color: '#8E8E93', fontSize: 14 },
  emptyWrap: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 32,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#EAEAEE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#000', textAlign: 'center' },
  emptyCta: {
    backgroundColor: '#000',
    borderRadius: 999,
    height: 44,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  emptyCtaText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
