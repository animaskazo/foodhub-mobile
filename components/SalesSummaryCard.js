import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop, Circle } from 'react-native-svg';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react-native';
import { ACCENT_BLUE } from '../lib/colors';
import { fmtMoney } from '../lib/store';
import { Bone, SkeletonSlot } from './Skeleton';
import { dateKey, localDate } from '../lib/dateRange';
import { seriesPointLabel } from './DashboardAnalytics';

const CHART_HEIGHT = 64;
const UP = { color: '#1B7F3B', background: '#E6F4EA', Icon: ArrowUpRight };
const DOWN = { color: '#C62828', background: '#FDECEC', Icon: ArrowDownRight };
const FLAT = { color: '#6E6E73', background: '#F0F0F2', Icon: Minus };

// Variación contra el período anterior. null cuando no hay base para comparar.
export function periodDelta(current, previous) {
  if (!(previous > 0)) return null;
  const percent = Math.round(((current - previous) / previous) * 100);
  return { percent, tone: percent > 0 ? UP : percent < 0 ? DOWN : FLAT };
}

// Curva suave (Catmull-Rom → Bézier) para el área de tendencia.
function smoothPath(points) {
  if (points.length < 2) return '';
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2.x},${p2.y}`;
  }
  return d;
}

function TrendChart({ days, unit }) {
  const [width, setWidth] = useState(0);
  const max = Math.max(...days.map(day => day.revenue), 0);
  const pad = 4;
  const points = width ? days.map((day, index) => ({
    x: (index / (days.length - 1)) * width,
    y: max ? pad + (1 - day.revenue / max) * (CHART_HEIGHT - pad * 2) : CHART_HEIGHT - pad,
  })) : [];
  const line = smoothPath(points);
  const last = points[points.length - 1];
  const best = days.reduce((top, day) => (day.revenue > top.revenue ? day : top), days[0]);
  return <View style={s.chart} onLayout={event => setWidth(event.nativeEvent.layout.width)}
    accessible accessibilityLabel={`Tendencia ${unit}, ${days.length} puntos. Mejor ${unit === 'por día' ? 'día' : 'tramo'}: ${seriesPointLabel(best)}, ${fmtMoney(best.revenue)}`}>
    {width > 0 && <Svg width={width} height={CHART_HEIGHT}>
      <Defs>
        <LinearGradient id="salesArea" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={ACCENT_BLUE} stopOpacity="0.18" />
          <Stop offset="1" stopColor={ACCENT_BLUE} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Path d={`${line} L${width},${CHART_HEIGHT} L0,${CHART_HEIGHT} Z`} fill="url(#salesArea)" />
      <Path d={line} fill="none" stroke={ACCENT_BLUE} strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
      {last && <Circle cx={Math.min(last.x, width - 4)} cy={last.y} r={4} fill="#fff" stroke={ACCENT_BLUE} strokeWidth={2.25} />}
    </Svg>}
  </View>;
}

function Stat({ label, value, loading, first }) {
  return <View style={[s.stat, !first && s.statDivider]} accessible={!loading} accessibilityLabel={`${label}: ${value}`}>
    <SkeletonSlot loading={loading} placeholder={<Bone width="70%" height={20} style={{ marginTop: 2 }} />}>
      <Text style={s.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.4}>{value}</Text>
    </SkeletonSlot>
    <Text style={s.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.4}>{label}</Text>
  </View>;
}

/**
 * Resumen del período en una sola tarjeta: ventas (dato principal), variación contra el período anterior,
 * tendencia de los últimos días y, abajo, pedidos · ticket promedio · visitas.
 * Jerarquía por tamaño y peso; color solo para la variación (siempre acompañada de signo y flecha).
 */
const axisDate = key => key === dateKey(new Date()) ? 'Hoy'
  : localDate(key).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '');

export default function SalesSummaryCard({ label, revenue, previous, previousLabel, orders, ticket, visits, series, range, loading }) {
  const days = series.points;
  const unit = series.size === 1 ? 'por día' : series.size === 7 ? 'por semana' : `cada ${series.size / 7} semanas`;
  const delta = periodDelta(revenue, previous);
  const DeltaIcon = delta?.tone.Icon;
  const amount = Math.round(Number(revenue) || 0).toLocaleString('es-CL');
  return <View style={s.card} accessibilityState={{ busy: loading }}>
    <Text style={s.label} maxFontSizeMultiplier={1.4}>{label}</Text>
    <SkeletonSlot loading={loading} placeholder={<Bone width="62%" height={40} radius={8} style={{ marginTop: 6 }} />}>
      <View style={s.valueRow} accessible accessibilityLabel={`${label}: ${fmtMoney(revenue)}`}>
        <Text style={s.currency} maxFontSizeMultiplier={1.2}>$</Text>
        <Text style={s.value} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.2}>{amount}</Text>
      </View>
    </SkeletonSlot>
    <SkeletonSlot loading={loading} placeholder={<Bone width="58%" height={22} radius={11} style={{ marginTop: 8 }} />}>
      {delta ? <View style={s.deltaRow} accessible
        accessibilityLabel={`${delta.percent > 0 ? 'Subió' : delta.percent < 0 ? 'Bajó' : 'Igual'} ${Math.abs(delta.percent)} por ciento ${previousLabel}, que vendió ${fmtMoney(previous)}`}>
        <View style={[s.pill, { backgroundColor: delta.tone.background }]}>
          <DeltaIcon size={14} color={delta.tone.color} strokeWidth={2.5} />
          <Text style={[s.pillText, { color: delta.tone.color }]} maxFontSizeMultiplier={1.3}>{delta.percent > 0 ? '+' : ''}{delta.percent}%</Text>
        </View>
        <Text style={s.deltaText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.3}>
          {previousLabel} · {fmtMoney(previous)}
        </Text>
      </View> : <Text style={[s.deltaText, s.deltaEmpty]} maxFontSizeMultiplier={1.3}>Sin ventas en el período anterior para comparar</Text>}
    </SkeletonSlot>

    {/* Tendencia del período elegido (un solo día no forma curva). */}
    {days.length > 1 && <SkeletonSlot loading={loading} placeholder={<Bone width="100%" height={CHART_HEIGHT} radius={10} style={{ marginTop: 16 }} />}>
      <TrendChart days={days} unit={unit} />
      <View style={s.chartAxis}>
        <Text style={s.axisText} maxFontSizeMultiplier={1.3}>{axisDate(range.start)}</Text>
        {unit !== 'por día' && <Text style={s.axisText} maxFontSizeMultiplier={1.3}>{unit[0].toUpperCase() + unit.slice(1)}</Text>}
        <Text style={s.axisText} maxFontSizeMultiplier={1.3}>{axisDate(range.end)}</Text>
      </View>
    </SkeletonSlot>}

    <View style={s.stats}>
      <Stat first label="Pedidos" value={orders.toLocaleString('es-CL')} loading={loading} />
      <Stat label="Ticket promedio" value={fmtMoney(ticket)} loading={loading} />
      <Stat label="Visitas" value={visits.toLocaleString('es-CL')} loading={loading} />
    </View>
  </View>;
}

const s = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 24, borderWidth: 1, borderColor: 'rgba(0, 0, 0, 0.06)', paddingTop: 18, paddingHorizontal: 18, paddingBottom: 4, marginBottom: 24 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: '#6E6E73' },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 2 },
  // Signo subordinado a las cifras; tracking negativo en tamaño display.
  currency: { fontSize: 24, lineHeight: 34, fontWeight: '700', color: '#3A3A3C', marginRight: 2, marginTop: 4 },
  value: { flexShrink: 1, fontSize: 44, lineHeight: 52, fontWeight: '800', color: '#000', letterSpacing: -1.6, fontVariant: ['tabular-nums'] },
  deltaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 6, paddingRight: 9, height: 26, borderRadius: 13 },
  pillText: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  deltaText: { flexShrink: 1, fontSize: 14, lineHeight: 20, color: '#6E6E73', fontVariant: ['tabular-nums'] },
  deltaEmpty: { marginTop: 6 },
  chart: { height: CHART_HEIGHT, marginTop: 16 },
  chartAxis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { fontSize: 12, lineHeight: 16, color: '#8E8E93' },
  stats: { flexDirection: 'row', marginTop: 16, marginHorizontal: -18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5EA' },
  stat: { flex: 1, minWidth: 0, paddingVertical: 14, paddingHorizontal: 14 },
  statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: '#E5E5EA' },
  statValue: { fontSize: 20, lineHeight: 26, fontWeight: '700', color: '#000', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 13, lineHeight: 18, color: '#6E6E73', marginTop: 2 },
});
