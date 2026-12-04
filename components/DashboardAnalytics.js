import { ACCENT_BLUE, ACCENT_BLUE_MUTED } from '../lib/colors';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { isRevenueOrderStatus } from '../lib/orderStatus';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Image, StyleSheet, Animated, AccessibilityInfo, useWindowDimensions } from 'react-native';
import { ShoppingBag, Store, Truck, CircleHelp, Tag, Banknote, CreditCard, Landmark } from 'lucide-react-native';
import Svg, { Polyline } from 'react-native-svg';
import { Bone, SkeletonSlot, SkeletonLines } from './Skeleton';
import { fmtMoney } from '../lib/store';

const CHANNELS = {
  pickup: { label: 'Retiro', Icon: ShoppingBag, color: ACCENT_BLUE },
  delivery: { label: 'Delivery', Icon: Truck, color: ACCENT_BLUE },
  local: { label: 'Local', Icon: Store, color: '#8E8E93' },
  other: { label: 'Otros', Icon: CircleHelp, color: '#AF52DE' },
};

export function classifyOrderChannel(order) {
  const deliveryType = String(order.delivery_type || '').trim().toLowerCase();
  const orderType = String(order.order_type || '').trim().toLowerCase();
  const values = [deliveryType, orderType];

  if (values.some(value => ['delivery', 'dispatch', 'despacho', 'shipping'].includes(value))) {
    return 'delivery';
  }
  if (values.some(value => ['pickup', 'pick_up', 'takeaway', 'take_away', 'retiro', 'retira'].includes(value))) {
    return 'pickup';
  }
  if (values.some(value => ['local', 'in_store', 'dine_in', 'dine-in', 'table', 'pos'].includes(value))) {
    return 'local';
  }
  return 'other';
}

export function summarizeChannels(orders) {
  const values = Object.fromEntries(Object.keys(CHANNELS).map(key => [key, { key, revenue: 0, count: 0 }]));
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    const channel = values[classifyOrderChannel(order)];
    channel.revenue += Number(order.total) || 0;
    channel.count += 1;
  });

  const totalRevenue = Object.values(values).reduce((sum, channel) => sum + channel.revenue, 0);
  return Object.values(values)
    .filter(channel => channel.count > 0)
    .map(channel => ({
      ...channel,
      percent: totalRevenue ? Math.round((channel.revenue / totalRevenue) * 100) : 0,
      ...CHANNELS[channel.key],
    }))
    .sort((a, b) => b.revenue - a.revenue);
}

export function summarizeDailySales(orders, dateKeys) {
  const totals = Object.fromEntries(dateKeys.map(key => [key, 0]));
  (orders || []).filter(order => isRevenueOrderStatus(order.status)).forEach(order => {
    const created = new Date(order.created_at);
    const key = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`;
    if (Object.prototype.hasOwnProperty.call(totals, key)) totals[key] += Number(order.total) || 0;
  });
  return dateKeys.map(key => ({ key, revenue: totals[key] }));
}

export function SalesSparkline({ days }) {
  const width = 82;
  const height = 32;
  const maxRevenue = Math.max(...days.map(day => day.revenue), 0);
  const points = days.map((day, index) => {
    const x = days.length > 1 ? (index / (days.length - 1)) * width : width / 2;
    const y = maxRevenue ? height - 3 - (day.revenue / maxRevenue) * (height - 7) : height - 3;
    return `${x},${y}`;
  }).join(' ');

  return (
    <Svg width={width} height={height} accessible accessibilityLabel="Tendencia reciente de ventas">
      <Polyline points={points} fill="none" stroke={ACCENT_BLUE} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function MetricCard({ label, value, Icon, loading }) {
  return <View style={styles.metricCard} accessible={!loading} accessibilityLabel={`${label}: ${value}`}>
    <SkeletonSlot loading={loading}
      placeholder={<Bone width="72%" height={24} radius={6} style={{ marginTop: 4 }} />}>
      <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </SkeletonSlot>
    <SkeletonSlot loading={loading} placeholder={<Bone width="80%" height={12} style={{ marginTop: 3 }} />}>
      <View style={styles.metricFooter}><Icon size={16} color="#6E6E73" strokeWidth={1.8} accessible={false} /><View style={styles.metricCopy}><Text style={styles.metricLabel}>{label}</Text></View></View>
    </SkeletonSlot>
  </View>;
}

export function DashboardMetricCards({ totalOrders, ticket, loading = false }) {
  return <View style={styles.metricsRow}>
    <MetricCard label="Pedidos" value={totalOrders.toLocaleString('es-CL')} Icon={ShoppingBag} loading={loading} />
    <MetricCard label="Ticket promedio" value={fmtMoney(ticket)} Icon={Tag} loading={loading} />
  </View>;
}

export function SalesByChannelCard({ channels, onLayout, loading = false }) {
  return <SalesBreakdownCard title="Ventas por canal" items={channels} onLayout={onLayout} loading={loading} />;
}

const PAYMENT_METHODS = {
  cash: { label: 'Efectivo', Icon: Banknote, color: ACCENT_BLUE },
  card: { label: 'Tarjeta', Icon: CreditCard, color: ACCENT_BLUE },
  transfer: { label: 'Transferencia', Icon: Landmark, color: '#8E8E93' },
  other: { label: 'Otros', Icon: CircleHelp, color: '#AF52DE' },
};

export function SalesByPaymentMethodCard({ methods, onLayout, loading = false }) {
  const items = methods.map(method => ({ ...method, ...PAYMENT_METHODS[method.key] }));
  return <SalesBreakdownCard title="Métodos de pago" items={items} onLayout={onLayout} loading={loading} />;
}

function SalesBreakdownCard({ title, items, onLayout, loading }) {
  const { fontScale } = useWindowDimensions();
  // Mount realistic rows from the first frame, and keep known rows during refresh.
  const rows = items.length ? items : loading ? [0, 1].map(index => ({ key: `loading-${index}`, label: 'Categoría', revenue: 0, percent: 0, Icon: CircleHelp })) : [];
  return <View style={[styles.card, { marginBottom: 0 }]} onLayout={onLayout} accessibilityState={{ busy: loading }}>
    <View style={styles.headingRow}><Text style={styles.title}>{title}</Text><Text style={styles.detailLabel}>Según ventas</Text></View>
    <View style={styles.breakdownList}>
      {rows.length ? rows.map((channel, index) => {
        const Icon = channel.Icon;
        const width = channel.revenue ? Math.max(channel.percent, 2) : 0;
        return <View key={channel.key} style={[styles.channelRow, index === rows.length - 1 && { marginBottom: 0 }]}>
          <View style={styles.channelTop}>
            <SkeletonSlot loading={loading} style={{ flex: 1, minWidth: 0 }} placeholder={<SkeletonLines widths={['78%']} height={11 * fontScale} style={{ marginTop: 2 * fontScale }} />}>
              <View style={styles.channelName}>
                {channel.key === 'pickup' ? <Image source={require('../assets/figma/analytics-shopping-bag.png')} style={styles.channelIcon} resizeMode="contain" /> : <Icon size={16} color="#000" strokeWidth={2} />}
                <Text style={styles.channelLabel}>{channel.label}</Text>
              </View>
            </SkeletonSlot>
            <View style={styles.channelValues}>
              <SkeletonSlot loading={loading} style={{ flex: 1, minWidth: 0 }} placeholder={<Bone width="85%" height={11 * fontScale} style={{ alignSelf: 'flex-end', marginTop: 2 * fontScale }} />}>
                <Text style={styles.channelAmount} numberOfLines={1} adjustsFontSizeToFit>{fmtMoney(channel.revenue)}</Text>
              </SkeletonSlot>
              <SkeletonSlot loading={loading} style={{ width: Math.ceil(40 * fontScale) }} placeholder={<Bone width="75%" height={11 * fontScale} style={{ alignSelf: 'flex-end', marginTop: 2 * fontScale }} />}>
                <Text style={styles.channelPercent} numberOfLines={1} adjustsFontSizeToFit>{channel.percent}%</Text>
              </SkeletonSlot>
            </View>
          </View>
          <View style={styles.track} accessible={!loading} accessibilityRole="progressbar" accessibilityLabel={`${channel.label}: ${channel.percent}% de las ventas`} accessibilityValue={{ min: 0, max: 100, now: channel.percent }}>
            {loading ? <Bone width="100%" height={4} radius={8} /> : <View style={[styles.fill, { width: `${width}%`, backgroundColor: ACCENT_BLUE }]} />}
          </View>
        </View>;
      }) : <Text style={styles.empty}>Aún no hay ventas en este período.</Text>}
    </View>
  </View>;
}

export function SalesTrendCard({ days, height = 159, onLayout, loading = false }) {
  const maxRevenue = Math.max(...days.map(day => day.revenue), 0);
  const total = days.reduce((sum, day) => sum + day.revenue, 0);
  return <View style={[styles.card, { minHeight: height, marginBottom: 0 }]} onLayout={onLayout} accessibilityLabel="Tendencia de ventas de los últimos siete días">
    <Text style={styles.trendTitle}>Tendencia de ventas</Text>
    <View style={styles.trendBody}>
      <View style={styles.trendSummary}>
        <SkeletonSlot loading={loading} placeholder={<Bone width="85%" height={23} style={{ marginTop: 3 }} />}><Text style={styles.trendValue} numberOfLines={1} adjustsFontSizeToFit>{fmtMoney(total)}</Text></SkeletonSlot>
        <SkeletonSlot loading={loading} placeholder={<Bone width="75%" height={10} style={{ marginTop: 2 }} />}><Text style={styles.trendCaption}>{total ? 'Últimos 7 días' : 'Sin ventas · 7 días'}</Text></SkeletonSlot>
      </View>
      <View style={[styles.trendChart, { height: Math.max(40, height - 66) }]}>
        {days.map((day, index) => {
          const date = new Date(`${day.key}T12:00:00`);
          const last = index === days.length - 1;
          return <View key={day.key} style={styles.barColumn} accessible={!loading} accessibilityLabel={`${date.toLocaleDateString('es-CL')}, ventas ${fmtMoney(day.revenue)}`}>
            <View style={styles.barTrack}>{loading ? <Bone width="54%" height={`${[45, 65, 50, 85, 60, 95, 70][index % 7]}%`} radius={3} /> : <View style={[styles.bar, { height: maxRevenue ? `${Math.max(day.revenue / maxRevenue * 90, day.revenue ? 4 : 1)}%` : 2, backgroundColor: last ? ACCENT_BLUE : ACCENT_BLUE_MUTED }]} />}</View>
            <SkeletonSlot loading={loading} placeholder={<Bone width={7} height={9} radius={3} style={{ marginTop: 8 }} />}><Text style={[styles.dayLabel, last && styles.todayLabel]}>{date.toLocaleDateString('es-CL', { weekday: 'narrow' })}</Text></SkeletonSlot>
          </View>;
        })}
      </View>
    </View>
  </View>;
}

export function DashboardAnalyticsCarousel({ channels, methods, days, loading = false }) {
  const { fontScale, width: windowWidth } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [measuredHeights, setMeasuredHeights] = useState([null, null, null]);
  const scroll = useRef(null);
  const currentPage = useRef(0);
  const [reduceMotion, setReduceMotion] = useState(true);
  const [position] = useState(() => new Animated.Value(0));
  const cardWidth = Math.max(1, width || windowWidth - 32);
  const interval = cardWidth + 12;
  // Figma: 370 × 159 for two rows; extra rows grow the card without compressing it.
  const height = Math.ceil(Math.max(159, cardWidth * 159 / 370) * Math.max(1, fontScale));
  const channelHeight = measuredHeights[0] ?? height + (Math.max(loading ? 2 : 1, channels.length) - 2) * Math.ceil(43 * Math.max(1, fontScale));
  const paymentHeight = measuredHeights[1] ?? height + (Math.max(loading ? 2 : 1, methods.length) - 2) * Math.ceil(43 * Math.max(1, fontScale));
  const trendHeight = measuredHeights[2] ?? height;
  const measureCard = (index, event) => {
    const nextHeight = Math.ceil(event.nativeEvent.layout.height);
    setMeasuredHeights(previous => {
      if (previous[index] === nextHeight) return previous;
      return previous.map((value, item) => item === index ? nextHeight : value);
    });
  };
  const [settledHeight] = useState(() => new Animated.Value(channelHeight));
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    settledHeight.setValue([channelHeight, paymentHeight, trendHeight][currentPage.current]);
  }, [channelHeight, paymentHeight, trendHeight, settledHeight]);
  const viewportHeight = reduceMotion ? settledHeight : position.interpolate({
    inputRange: [0, interval, interval * 2],
    outputRange: [channelHeight, paymentHeight, trendHeight],
    extrapolate: 'clamp',
  });
  useEffect(() => {
    position.setValue(currentPage.current * interval);
    if (width) scroll.current?.scrollTo({ x: currentPage.current * interval, animated: false });
  }, [width, interval, position]);
  const finishScroll = event => {
    const index = Math.max(0, Math.min(2, Math.round(event.nativeEvent.contentOffset.x / interval)));
    currentPage.current = index;
    settledHeight.setValue([channelHeight, paymentHeight, trendHeight][index]);
  };
  return <View style={styles.carousel} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <Animated.ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false}
      snapToInterval={interval} snapToAlignment="start" decelerationRate="fast" disableIntervalMomentum
      directionalLockEnabled nestedScrollEnabled contentInsetAdjustmentBehavior="never"
      style={{ height: viewportHeight }} contentContainerStyle={styles.carouselContent}
      onMomentumScrollEnd={finishScroll}
      scrollEventThrottle={16}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: position } } }], { useNativeDriver: false })}>
      {[
        <SalesByChannelCard key="channels" channels={channels} loading={loading} onLayout={event => measureCard(0, event)} />,
        <SalesByPaymentMethodCard key="payments" methods={methods} loading={loading} onLayout={event => measureCard(1, event)} />,
        <SalesTrendCard key="trend" days={days} height={height} loading={loading} onLayout={event => measureCard(2, event)} />,
      ].map((card, index) => <View key={index} style={{ width: cardWidth }}>{card}</View>)}
    </Animated.ScrollView>

  </View>;
}

const styles = StyleSheet.create({
  carousel: { marginBottom: 32 },
  carouselContent: { gap: 12, paddingRight: 0, alignItems: 'flex-start' },
  metricsRow: { flexDirection: 'row', gap: 10, marginBottom: 32 },
  metricCard: { flex: 1, minWidth: 0, minHeight: 104, justifyContent: 'center', gap: 8, backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(0,0,0,0.07)', borderRadius: 18, padding: 16 },
  metricFooter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metricCopy: { flex: 1, minWidth: 0 },
  metricLabel: { color: '#6E6E73', fontSize: 12, lineHeight: 18, fontWeight: '500' },
  metricValue: { color: '#111', fontSize: 26, lineHeight: 32, fontWeight: '700', letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  headingRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: 32 },
  title: { flex: 1, minWidth: 0, color: '#000', fontSize: 16, lineHeight: 19, fontWeight: '700' },
  detailLabel: { flexShrink: 0, color: '#7F7F7F', fontSize: 12, lineHeight: 15, fontWeight: '500' },
  trendTitle: { fontSize: 16, lineHeight: 19, fontWeight: '700', color: '#111' },
  trendBody: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  trendSummary: { flex: 1, minWidth: 0, gap: 4 },
  trendValue: { fontSize: 24, lineHeight: 28, fontWeight: '700', letterSpacing: -0.5, color: '#111' },
  trendCaption: { fontSize: 11, lineHeight: 15, color: '#6E6E73' },
  trendChart: { width: '48%', flexDirection: 'row', gap: 4 },
  breakdownList: { paddingBottom: 5 },
  channelIcon: { width: 16, height: 16 },
  channelRow: { marginBottom: 15 },
  channelTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 },
  channelName: { flexDirection: 'row', alignItems: 'center', gap: 9, minWidth: 0 },
  channelLabel: { flexShrink: 1, color: '#000', fontSize: 12, lineHeight: 15, fontWeight: '700' },
  channelValues: { width: '52%', flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  channelAmount: { minWidth: 0, textAlign: 'right', fontVariant: ['tabular-nums'], color: '#000', fontSize: 12, lineHeight: 15, fontWeight: '700' },
  channelPercent: { flexShrink: 0, fontVariant: ['tabular-nums'], color: '#7F7F7F', fontSize: 12, lineHeight: 15, fontWeight: '700', textAlign: 'right' },
  track: { width: '100%', height: 4, overflow: 'hidden', backgroundColor: SCREEN_BACKGROUND, borderRadius: 8 },
  fill: { height: '100%', borderRadius: 8 },
  barColumn: { flex: 1, alignSelf: 'stretch', alignItems: 'center', minHeight: 0 },
  barTrack: { flex: 1, minHeight: 0, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '54%', minWidth: 6, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  dayLabel: { marginTop: 6, color: '#8E8E93', fontSize: 10, lineHeight: 14, textTransform: 'capitalize' },
  todayLabel: { color: ACCENT_BLUE, fontWeight: '700' },
  empty: { color: '#8E8E93', fontSize: 13, lineHeight: 20, paddingVertical: 3 },
  emptyTrend: { color: '#8E8E93', fontSize: 11, marginTop: 8 },
});
