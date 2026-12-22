import { SCREEN_BACKGROUND } from '../lib/surfaces';
import ScreenHeader from './ScreenHeader';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Animated, Easing, AccessibilityInfo, AppState, Platform } from 'react-native';
import { Search, Funnel } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAB_BAR_CLEARANCE } from './TabBar';

const SkeletonOpacity = createContext(null);

// Every placeholder shares one quiet pulse, with no per-item animation loops.
export function SkeletonProvider({ children }) {
  const [opacity] = useState(() => new Animated.Value(0.55));
  const [reduceMotion, setReduceMotion] = useState(true);
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const appSub = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => { mounted = false; sub.remove(); appSub.remove(); };
  }, []);
  useEffect(() => {
    if (reduceMotion || !active) { opacity.setValue(0.7); return; }
    const step = toValue => Animated.timing(opacity, { toValue, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web', isInteraction: false });
    const loop = Animated.loop(Animated.sequence([step(0.85), step(0.55)]));
    loop.start();
    return () => loop.stop();
  }, [opacity, reduceMotion, active]);
  return <SkeletonOpacity.Provider value={opacity}>{children}</SkeletonOpacity.Provider>;
}

export function Bone({ width, height, radius = 6, style }) {
  const opacity = useContext(SkeletonOpacity) ?? 0.7;
  return <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no"
    style={[{ width, height, borderRadius: radius, backgroundColor: '#E7E7E4', opacity }, style]} />;
}

export function SkeletonLines({ widths = ['72%', '44%'], height = 12, gap = 8, style }) {
  return <View style={[{ gap }, style]}>{widths.map((width, index) => <Bone key={index} width={width} height={height} radius={4} />)}</View>;
}

export function SkeletonSurface({ children, style }) {
  return <View pointerEvents="none" style={[s.surface, style]}>{children}</View>;
}

export function SkeletonRow({ imageSize = 0, trailing = false, lines = 2, style }) {
  return <View style={[s.row, style]}>
    {imageSize > 0 && <Bone width={imageSize} height={imageSize} radius={12} />}
    <SkeletonLines widths={lines === 1 ? ['66%'] : ['72%', '42%']} style={{ flex: 1 }} />
    {trailing && <Bone width={44} height={20} radius={6} />}
  </View>;
}

export function SkeletonField({ height = 50, multiline = false, style }) {
  return <View style={[s.field, { height }, style]}><SkeletonLines widths={multiline ? ['92%', '84%', '58%'] : ['56%']} /></View>;
}

// Real content stays mounted and determines geometry; the overlay never reflows it.
export function SkeletonSlot({ loading, children, placeholder, style }) {
  return <View style={style} accessibilityState={{ busy: loading }}>
    <View style={loading && { opacity: 0 }} pointerEvents={loading ? 'none' : 'auto'}
      accessibilityElementsHidden={loading} importantForAccessibility={loading ? 'no-hide-descendants' : 'auto'}>{children}</View>
    {loading && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} accessible={false}>
      {placeholder || <Bone radius={6} style={StyleSheet.absoluteFill} />}
    </View>}
  </View>;
}

export function DashboardSalesPlaceholder() {
  return <SkeletonSurface style={[StyleSheet.absoluteFill, { bottom: 16, borderRadius: 20 }]}>
    <SkeletonLines widths={['36%', '64%']} height={16} gap={14} />
    <SkeletonLines widths={['60%', '42%']} height={10} style={{ marginTop: 16 }} />
  </SkeletonSurface>;
}

function OrderPlaceholderContent({ showActions = true }) {
  return <>
    <View style={s.between}><Bone width="40%" height={22} /><Bone width="28%" height={18} /></View>
    <Bone width={158} height={20} radius={10} style={{ marginTop: 18 }} />
    <SkeletonLines widths={['62%', '78%']} height={12} gap={12} style={{ marginTop: 20 }} />
    {showActions && <View style={s.orderActions}><Bone width="66%" height={28} radius={14} /></View>}
  </>;
}

export function DashboardOrderCardPlaceholder({ order }) {
  return <SkeletonSurface style={[StyleSheet.absoluteFill, { bottom: 16 }]}>
    <OrderPlaceholderContent showActions={!['ready', 'delivered'].includes(order?.status)} />
  </SkeletonSurface>;
}

export function OrderRowPlaceholder() {
  return <SkeletonSurface style={StyleSheet.absoluteFill}><SkeletonRow trailing /><SkeletonLines widths={['54%']} style={{ marginTop: 16 }} /></SkeletonSurface>;
}

export function DashboardSkeleton() {
  const insets = useSafeAreaInsets();
  return <View style={s.page} accessibilityLabel="Cargando resumen" accessibilityState={{ busy: true }}>
    <Bone height={110 + insets.top} radius={0} />
    <View style={s.content}>
      <SkeletonLines widths={['52%']} height={22} style={{ marginBottom: 20 }} />
      <SkeletonSurface><SkeletonLines widths={['36%', '64%', '48%']} height={16} gap={14} /></SkeletonSurface>
      <View style={[s.between, { gap: 10, marginVertical: 16 }]}>{[0, 1].map(index => <SkeletonSurface key={index} style={{ flex: 1 }}><SkeletonLines widths={['62%', '78%']} height={16} gap={14} /></SkeletonSurface>)}</View>
      <SkeletonSurface><SkeletonLines widths={['48%']} height={16} /><SkeletonRow trailing style={{ marginTop: 20 }} /><SkeletonRow trailing /></SkeletonSurface>
    </View>
  </View>;
}

export function SalesSkeleton() {
  return <View style={s.page} accessibilityLabel="Cargando pedidos" accessibilityState={{ busy: true }}>
    <ScreenHeader title="Pedidos" leading={<View style={s.icon}><Funnel size={20} color="#737373" /></View>} action={<View style={s.icon}><Search size={20} color="#737373" /></View>} />
    <View style={s.orderTabs}>{['Recibidos', 'Cocina', 'Listos'].map(label => <Text key={label} style={s.tabLabel}>{label}</Text>)}</View>
    <ScrollView scrollEnabled={false} showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>
      <SkeletonLines widths={['38%', '54%']} height={14} style={{ marginBottom: 20 }} />
      {[0, 1, 2].map(index => <SkeletonSurface key={index} style={s.orderCard}><OrderPlaceholderContent /></SkeletonSurface>)}
    </ScrollView>
  </View>;
}

// Delivery (repartidor): mismas pestañas Listos / Entregados y tarjetas con la forma
// de las reales (estado, dirección, cliente y pago, con el botón Tomar a la derecha).
export function DriverSalesSkeleton() {
  return <View style={s.page} accessibilityLabel="Cargando pedidos de delivery" accessibilityState={{ busy: true }}>
    <ScreenHeader title="Delivery" />
    <View style={s.orderTabs}>{['Listos', 'Entregados'].map(label => <Text key={label} style={s.tabLabel}>{label}</Text>)}</View>
    <ScrollView scrollEnabled={false} showsVerticalScrollIndicator={false} contentContainerStyle={s.content}>
      <SkeletonLines widths={['30%']} height={14} style={{ marginBottom: 14 }} />
      {[0, 1, 2, 3].map(index => <SkeletonSurface key={index} style={s.driverCard}>
        <View style={{ flex: 1 }}>
          <SkeletonLines widths={['32%', '82%', '46%', '38%']} height={12} gap={9} />
        </View>
        <Bone width={76} height={36} radius={18} />
      </SkeletonSurface>)}
    </ScrollView>
  </View>;
}

function SellCard() {
  return <View style={s.sellCard}><View style={{ flex: 1 }}><Bone radius={0} style={StyleSheet.absoluteFill} /></View>
    <SkeletonLines widths={['76%', '42%']} height={11} style={{ padding: 12 }} />
  </View>;
}

export function SellSkeleton({ onBack }) {
  return <View style={s.page} accessibilityLabel="Cargando punto de venta" accessibilityState={{ busy: true }}>
    <ScreenHeader onBack={onBack} title="Punto de venta" action={<View style={s.icon}><Search size={20} color="#737373" /></View>} />
    <View style={s.sellTabs}>{[64, 92, 76].map(width => <Bone key={width} width={width} height={30} radius={15} />)}</View>
    <View style={s.content}>
      <SkeletonLines widths={['34%']} height={16} style={{ marginBottom: 16 }} />
      <View style={{ flexDirection: 'row', gap: 10 }}>{[0, 1].map(column => <View key={column} style={{ flex: 1, gap: 10 }}>{[0, 1, 2].map(row => <SellCard key={row} />)}</View>)}</View>
    </View>
  </View>;
}

export function ProductOptionsSkeleton() {
  return <View accessibilityLabel="Cargando opciones del producto" accessibilityState={{ busy: true }}>
    {[0, 1].map(group => <View key={group} style={{ marginBottom: 20 }}>
      <SkeletonLines widths={['38%']} height={16} style={{ marginBottom: 12 }} />
      <SkeletonSurface style={{ paddingVertical: 0 }}><SkeletonRow lines={1} trailing style={{ minHeight: 52 }} /><SkeletonRow lines={1} trailing style={{ minHeight: 52 }} /></SkeletonSurface>
    </View>)}
  </View>;
}

export function LoginSkeleton() {
  const insets = useSafeAreaInsets();
  return <View style={[s.page, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingHorizontal: 28 }]} accessibilityLabel="Cargando aplicación" accessibilityState={{ busy: true }}>
    <Text style={s.brand}>FoodHub</Text>
    <View style={{ flex: 1, justifyContent: 'center', paddingVertical: 32 }}>
      <View style={{ width: '100%', maxWidth: 420, minHeight: 496, alignSelf: 'center' }}>
        <View style={{ height: 132, alignItems: 'center' }}><Bone width="58%" height={24} style={{ marginTop: 7 }} /><Bone width="78%" height={12} style={{ marginTop: 32 }} /></View>
        <SkeletonField height={56} style={{ borderRadius: 28 }} /><SkeletonField height={56} style={{ borderRadius: 28, marginTop: 20 }} />
        <Bone height={56} radius={28} style={{ marginTop: 56 }} />
        <Bone width="52%" height={10} style={{ alignSelf: 'center', marginTop: 32 }} />
      </View>
    </View>
  </View>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { padding: 16, paddingBottom: TAB_BAR_CLEARANCE },
  surface: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 12 },
  field: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#F0F0ED', paddingHorizontal: 16, justifyContent: 'center' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  orderActions: { position: 'absolute', bottom: 16, right: 16, left: 16, alignItems: 'flex-end' },
  orderCard: { height: 218, marginBottom: 16 },
  driverCard: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8, paddingVertical: 14 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  orderTabs: { flexDirection: 'row', height: 40, margin: 16, marginTop: 16, marginBottom: 0, paddingHorizontal: 4, gap: 12, borderRadius: 20, backgroundColor: '#E3E3DF', alignItems: 'center' },
  tabLabel: { flex: 1, fontSize: 12, lineHeight: 15, fontWeight: '600', color: '#000', textAlign: 'center' },
  sellTabs: { flexDirection: 'row', gap: 8, alignItems: 'center', height: 48, paddingHorizontal: 16, marginTop: 12, marginBottom: 16 },
  sellCard: { aspectRatio: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: '#fff' },
  brand: { fontSize: 30, lineHeight: 38, fontWeight: '700', letterSpacing: -1, textAlign: 'center', paddingVertical: 20, color: '#000' },
});
