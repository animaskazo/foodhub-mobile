import React, { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Banknote, CircleHelp, CreditCard, Landmark, ShoppingBag, Store, Truck } from 'lucide-react-native';
import { ACCENT_BLUE, ACCENT_BLUE_MUTED } from '../lib/colors';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { fmtMoney } from '../lib/store';
import { Bone, SkeletonSlot } from './Skeleton';
import { useReduceMotion } from './PinPad';
import { periodDelta } from './SalesSummaryCard';

const TABS = [
  { key: 'channels', label: 'Canal' },
  { key: 'payments', label: 'Pago' },
  { key: 'hours', label: 'Horario' },
];

const ICONS = {
  pickup: ShoppingBag, delivery: Truck, local: Store,
  cash: Banknote, card: CreditCard, transfer: Landmark,
  other: CircleHelp,
};
const PAYMENT_LABELS = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia', other: 'Otros' };


const plural = (count, one, many) => `${count.toLocaleString('es-CL')} ${count === 1 ? one : many}`;
const hourLabel = hour => `${String(hour).padStart(2, '0')}:00`;

function Segmented({ value, onChange, reduceMotion }) {
  const [width, setWidth] = useState(0);
  const index = TABS.findIndex(tab => tab.key === value);
  const [offset] = useState(() => new Animated.Value(index));
  useEffect(() => {
    if (reduceMotion) offset.setValue(index);
    else Animated.spring(offset, { toValue: index, useNativeDriver: true, stiffness: 420, damping: 36, mass: 1 }).start();
  }, [index, offset, reduceMotion]);
  const segment = width / TABS.length;
  return <View style={s.segmented} accessibilityRole="tablist" onLayout={event => setWidth(event.nativeEvent.layout.width - 4)}>
    {width > 0 && <Animated.View pointerEvents="none" style={[s.thumb, { width: segment, transform: [{ translateX: Animated.multiply(offset, segment) }] }]} />}
    {TABS.map(tab => {
      const selected = tab.key === value;
      return <Pressable key={tab.key} style={s.segment} hitSlop={{ top: 6, bottom: 6 }}
        accessibilityRole="tab" accessibilityState={{ selected }}
        onPressIn={() => { if (!selected) onChange(tab.key); }}>
        <Text style={[s.segmentText, selected && s.segmentTextOn]} maxFontSizeMultiplier={1.3}>{tab.label}</Text>
      </Pressable>;
    })}
  </View>;
}

function DeltaBadge({ current, previous }) {
  const delta = periodDelta(current, previous);
  if (!delta) return null;
  const Icon = delta.tone.Icon;
  return <View style={s.delta} accessible accessibilityLabel={`${delta.percent > 0 ? 'Sube' : delta.percent < 0 ? 'Baja' : 'Sin cambio'} ${Math.abs(delta.percent)}% respecto al período anterior`}>
    <Icon size={12} color={delta.tone.color} strokeWidth={2.4} />
    <Text style={[s.deltaText, { color: delta.tone.color }]}>{Math.abs(delta.percent)}%</Text>
  </View>;
}

function Breakdown({ items, countLabel }) {
  if (!items.length) return <Text style={s.empty}>Aún no hay ventas en este período.</Text>;
  return <>
    {items.map((item, index) => {
      const Icon = ICONS[item.key] || CircleHelp;
      return <View key={item.key} style={[s.row, index > 0 && s.rowDivider]} accessible
        accessibilityLabel={`${item.label}: ${fmtMoney(item.revenue)}, ${item.percent}% de las ventas, ${plural(item.count, countLabel[0], countLabel[1])}`}>
        <Icon size={20} color="#000" strokeWidth={1.8} />
        <View style={s.rowCopy}>
          <Text style={s.rowLabel} numberOfLines={1}>{item.label}</Text>
          <Text style={s.rowMeta} numberOfLines={1}>{plural(item.count, countLabel[0], countLabel[1])}</Text>
        </View>
        <View style={s.rowValues}>
          <Text style={s.rowAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{fmtMoney(item.revenue)}</Text>
          <View style={s.rowShare}>
            <Text style={s.rowPercent}>{item.percent}%</Text>
            <DeltaBadge current={item.revenue} previous={item.previousRevenue} />
          </View>
        </View>
      </View>;
    })}
  </>;
}

function Hours({ hours, peak }) {
  if (!peak) return <Text style={s.empty}>Aún no hay ventas en este período.</Text>;
  const max = Math.max(...hours.map(hour => hour.revenue), 1);
  return <>
    <View style={s.peak} accessible accessibilityLabel={`Hora peak de ${hourLabel(peak.hour)} a ${hourLabel((peak.hour + 1) % 24)}, ${fmtMoney(peak.revenue)}, ${plural(peak.count, 'pedido', 'pedidos')}`}>
      <Text style={s.peakLabel}>Hora peak</Text>
      <Text style={s.peakValue}>{hourLabel(peak.hour)}–{hourLabel((peak.hour + 1) % 24)}</Text>
      <Text style={s.rowMeta}>{fmtMoney(peak.revenue)} · {plural(peak.count, 'pedido', 'pedidos')}</Text>
    </View>
    <View style={s.hourChart}>
      {hours.map(hour => {
        const isPeak = hour.hour === peak.hour;
        return <View key={hour.hour} style={s.hourColumn} accessible
          accessibilityLabel={`${hourLabel(hour.hour)}: ${fmtMoney(hour.revenue)}, ${plural(hour.count, 'pedido', 'pedidos')}`}>
          <View style={s.hourTrack}>
            <View style={[s.hourBar, { height: `${hour.revenue ? Math.max(hour.revenue / max * 100, 4) : 2}%`, backgroundColor: isPeak ? ACCENT_BLUE : hour.revenue ? ACCENT_BLUE_MUTED : SCREEN_BACKGROUND }]} />
          </View>
          <Text style={[s.hourText, isPeak && s.hourTextPeak]} numberOfLines={1}>{isPeak || hour.hour % 3 === 0 ? hour.hour : ' '}</Text>
        </View>;
      })}
    </View>
  </>;
}

/**
 * Contenedor que anima su alto al cambiar el contenido (pestaña o datos), para que lo que
 * está debajo baje o suba con suavidad. Sin LayoutAnimation (inestable en Fabric/Release):
 * mide el contenido y anima el alto con Animated.
 */
function AutoHeight({ children, reduceMotion, contentKey }) {
  const [height] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));
  const [measured, setMeasured] = useState(false);
  const [target, setTarget] = useState(0);
  useEffect(() => {
    if (!measured) return;
    if (reduceMotion) height.setValue(target);
    else Animated.spring(height, { toValue: target, stiffness: 320, damping: 34, mass: 1, useNativeDriver: false }).start();
  }, [target, measured, reduceMotion, height]);
  // El contenido nuevo entra con un fundido corto.
  useEffect(() => {
    if (reduceMotion) return;
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [contentKey, fade, reduceMotion]);
  const onLayout = event => {
    const next = Math.ceil(event.nativeEvent.layout.height);
    if (!measured) { height.setValue(next); setMeasured(true); }
    setTarget(next);
  };
  return <Animated.View style={measured ? { height, overflow: 'hidden' } : null}>
    <Animated.View onLayout={onLayout} style={[measured && s.measure, { opacity: fade }]}>{children}</Animated.View>
  </Animated.View>;
}

/** Desglose del período: canal, método de pago y horario en una sola tarjeta con selector. */
export default function SalesBreakdownCard({ channels, methods, hours, loading = false }) {
  const [tab, setTab] = useState('channels');
  const reduceMotion = useReduceMotion();
  const change = next => {
    Haptics.selectionAsync().catch(() => {});
    setTab(next);
  };
  const paymentItems = methods.map(method => ({ ...method, label: PAYMENT_LABELS[method.key] || 'Otros' }));
  return <View style={s.card} accessibilityState={{ busy: loading }}>
    <Segmented value={tab} onChange={change} reduceMotion={reduceMotion} />
    <AutoHeight reduceMotion={reduceMotion} contentKey={tab}>
      <SkeletonSlot loading={loading} placeholder={<View style={{ gap: 14, marginTop: 4 }}>
        <Bone width="100%" height={36} radius={10} />
        <Bone width="100%" height={36} radius={10} />
      </View>}>
        <View>
          {tab === 'channels' && <Breakdown items={channels} countLabel={['pedido', 'pedidos']} />}
          {tab === 'payments' && <Breakdown items={paymentItems} countLabel={['pago', 'pagos']} />}
          {tab === 'hours' && <Hours hours={hours.hours} peak={hours.peak} />}
        </View>
      </SkeletonSlot>
    </AutoHeight>
  </View>;
}

const s = StyleSheet.create({
  measure: { position: 'absolute', top: 0, left: 0, right: 0 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 32 },
  segmented: { flexDirection: 'row', backgroundColor: '#EEEEF0', borderRadius: 9, padding: 2, marginBottom: 8 },
  thumb: { position: 'absolute', top: 2, bottom: 2, left: 2, backgroundColor: '#fff', borderRadius: 7, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  segment: { flex: 1, minHeight: 30, alignItems: 'center', justifyContent: 'center' },
  segmentText: { color: '#3C3C43', fontSize: 13, fontWeight: '500' },
  segmentTextOn: { color: '#000', fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(60,60,67,0.18)' },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowLabel: { color: '#000', fontSize: 15, lineHeight: 19, fontWeight: '600' },
  rowMeta: { color: '#6E6E73', fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
  rowValues: { alignItems: 'flex-end', gap: 2, maxWidth: '48%' },
  rowAmount: { color: '#000', fontSize: 15, lineHeight: 19, fontWeight: '600', fontVariant: ['tabular-nums'] },
  rowShare: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowPercent: { color: '#6E6E73', fontSize: 12, lineHeight: 16, fontWeight: '500', fontVariant: ['tabular-nums'] },
  delta: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  deltaText: { fontSize: 12, lineHeight: 16, fontWeight: '600', fontVariant: ['tabular-nums'] },
  peak: { gap: 2, marginBottom: 14 },
  peakLabel: { color: '#6E6E73', fontSize: 12, lineHeight: 16, fontWeight: '500' },
  peakValue: { color: '#000', fontSize: 24, lineHeight: 29, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  hourChart: { flexDirection: 'row', height: 96, gap: 3 },
  hourColumn: { flex: 1, alignItems: 'center' },
  hourTrack: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  hourBar: { width: '100%', borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  hourText: { marginTop: 5, color: '#8E8E93', fontSize: 10, lineHeight: 13, fontVariant: ['tabular-nums'] },
  hourTextPeak: { color: ACCENT_BLUE, fontWeight: '700' },
  empty: { color: '#8E8E93', fontSize: 13, lineHeight: 20, paddingVertical: 8 },
});
