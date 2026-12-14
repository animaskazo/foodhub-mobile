import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react-native';
import { ACCENT_BLUE, ACCENT_BLUE_MUTED } from '../../lib/colors';
import { Bone, SkeletonSlot } from '../Skeleton';
import { fmtMoney } from '../../lib/store';

// Piezas compartidas de las pestañas de Reportes: tarjetas blancas (radio 20) sobre el
// fondo de la pantalla, cifras con números tabulares y color solo para alertas reales.

export const CHIP = {
  ok: { bg: '#EAF8EE', fg: '#1E7B34' },
  danger: { bg: '#FDECEC', fg: '#C4161C' },
  warning: { bg: '#FFF4E5', fg: '#B25000' },
  info: { bg: '#E8EEFC', fg: ACCENT_BLUE },
  neutral: { bg: '#F2F2F0', fg: '#6E6E73' },
};
const TONE_TEXT = { good: '#1E7B34', bad: '#C4161C', warning: '#B25000', info: ACCENT_BLUE };

export const pct = value => `${Math.round((Number(value) || 0) * 100)}%`;
export const signedPct = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(Math.round(value * 100))}%`;
// "$336 mil" o "$1,2 M": cabe en las tarjetas chicas sin perder la escala.
export function fmtCompact(value) {
  const n = Math.round(Number(value) || 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 })} M`;
  if (abs >= 1e5) return `${sign}$${Math.round(abs / 1000).toLocaleString('es-CL')} mil`;
  return `${sign}${fmtMoney(abs)}`;
}
export const plural = (count, one, many) => `${Number(count || 0).toLocaleString('es-CL')} ${count === 1 ? one : many}`;

export function Chip({ tone = 'neutral', label, style }) {
  const colors = CHIP[tone] || CHIP.neutral;
  return <View style={[s.chip, { backgroundColor: colors.bg }, style]}>
    <Text style={[s.chipText, { color: colors.fg }]} numberOfLines={1}>{label}</Text>
  </View>;
}

// Variación contra el período anterior. tone: up (verde), down (rojo) o flat (gris).
export function DeltaPill({ tone, text }) {
  const colors = tone === 'up' ? CHIP.ok : tone === 'down' ? CHIP.danger : CHIP.neutral;
  const Icon = tone === 'up' ? ArrowUpRight : tone === 'down' ? ArrowDownRight : Minus;
  return <View style={[s.delta, { backgroundColor: colors.bg }]}>
    <Icon size={15} color={colors.fg} strokeWidth={2.4} />
    <Text style={[s.deltaText, { color: colors.fg }]}>{text}</Text>
  </View>;
}

// Número principal de la pestaña, comparado con el período anterior.
export function Hero({ label, value, delta, note, loading }) {
  return <View style={s.hero} accessibilityState={{ busy: loading }}>
    <Text style={s.heroLabel} maxFontSizeMultiplier={1.4}>{label}</Text>
    <SkeletonSlot loading={loading} placeholder={<Bone width="66%" height={44} radius={8} style={{ marginTop: 6 }} />}>
      <Text style={s.heroValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.2}>{value}</Text>
    </SkeletonSlot>
    <SkeletonSlot loading={loading} placeholder={<Bone width="52%" height={26} radius={13} style={{ marginTop: 10 }} />}>
      {delta ? <DeltaPill tone={delta.tone} text={delta.text} /> : note ? <Text style={s.heroNote}>{note}</Text> : null}
    </SkeletonSlot>
  </View>;
}

export function KpiRow({ children }) {
  return <View style={s.kpis}>{children}</View>;
}

// Cifra secundaria. detailTone colorea la línea de detalle (good/bad/warning) y valueTone la cifra.
export function Kpi({ value, label, detail, detailTone, valueTone, loading }) {
  return <View style={s.kpi} accessible={!loading} accessibilityLabel={`${label}: ${value}${detail ? `, ${detail}` : ''}`}>
    <SkeletonSlot loading={loading} placeholder={<Bone width="72%" height={24} style={{ marginTop: 2 }} />}>
      <Text style={[s.kpiValue, valueTone && { color: TONE_TEXT[valueTone] }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</Text>
    </SkeletonSlot>
    <Text style={s.kpiLabel} numberOfLines={2}>{label}</Text>
    {detail ? <SkeletonSlot loading={loading} placeholder={<Bone width="55%" height={11} style={{ marginTop: 4 }} />}>
      <Text style={[s.kpiDetail, detailTone && { color: TONE_TEXT[detailTone] }]} numberOfLines={2}>{detail}</Text>
    </SkeletonSlot> : null}
  </View>;
}

// Tarjeta blanca con título, bajada y un dato opcional a la derecha.
export function ReportCard({ title, subtitle, accessory, children, loading, style }) {
  return <View style={[s.card, style]} accessibilityState={{ busy: loading }}>
    {title ? <View style={s.cardHead}>
      <Text style={s.cardTitle} accessibilityRole="header">{title}</Text>
      {accessory ? <SkeletonSlot loading={loading} placeholder={<Bone width={64} height={20} />}>{accessory}</SkeletonSlot> : null}
    </View> : null}
    {subtitle ? <SkeletonSlot loading={loading} placeholder={<Bone width="62%" height={13} style={{ marginTop: 6 }} />}>
      <Text style={s.cardSubtitle}>{subtitle}</Text>
    </SkeletonSlot> : null}
    {children}
  </View>;
}

export function Unavailable({ text = 'No disponible por ahora.' }) {
  return <Text style={s.muted}>{text}</Text>;
}

export function Empty({ text }) {
  return <Text style={s.muted}>{text}</Text>;
}

export function SectionTitle({ children }) {
  return <Text style={s.section} accessibilityRole="header">{children}</Text>;
}

// Barras verticales: la destacada en azul sólido, el resto en azul suave.
export function VBars({ items, highlight, loading, height = 128 }) {
  if (loading) {
    return <View style={[s.bars, { height }]}>{[45, 70, 55, 90, 60, 80, 50].map((h, i) =>
      <View key={i} style={s.barCol}><View style={s.barTrack}><Bone width="62%" height={`${h}%`} radius={6} /></View><Bone width={16} height={10} style={{ marginTop: 8 }} /></View>)}</View>;
  }
  const max = Math.max(...items.map(item => item.value), 0);
  const dense = items.length > 12;
  const every = dense ? Math.ceil(items.length / 8) : 1;
  return <View style={[s.bars, { height }]}>
    {items.map((item, index) => {
      const active = highlight != null && highlight === item.key;
      const showLabel = !dense || index % every === 0 || active;
      return <View key={item.key} style={s.barCol} accessible accessibilityLabel={item.a11y}>
        <View style={s.barTrack}>
          <View style={[s.bar, dense && s.barDense, {
            height: max ? `${Math.max((item.value / max) * 100, item.value ? 4 : 2)}%` : 3,
            backgroundColor: active ? ACCENT_BLUE : ACCENT_BLUE_MUTED,
          }]} />
        </View>
        <Text style={[s.barLabel, active && s.barLabelActive]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{showLabel ? item.label : ' '}</Text>
      </View>;
    })}
  </View>;
}

// Fila con barra horizontal: nombre y cifras arriba, la proporción debajo.
export function MeterRow({ label, value, detail, ratio, color = ACCENT_BLUE, a11y, last, leading }) {
  return <View style={[s.meter, !last && s.meterGap]} accessible accessibilityLabel={a11y || `${label}: ${value}`}>
    <View style={s.meterTop}>
      {leading}
      <Text style={s.meterLabel} numberOfLines={1}>{label}</Text>
      <Text style={s.meterValue} numberOfLines={1}>{value}</Text>
      {detail ? <Text style={s.meterDetail} numberOfLines={1}>{detail}</Text> : null}
    </View>
    <View style={s.track}><View style={[s.fill, { width: `${Math.max(0, Math.min(1, ratio || 0)) * 100}%`, backgroundColor: color }]} /></View>
  </View>;
}

export function KV({ label, value, strong, tone }) {
  return <View style={s.kv}>
    <Text style={s.kvLabel}>{label}</Text>
    <Text style={[s.kvValue, strong && s.kvStrong, tone && { color: TONE_TEXT[tone] }]}>{value}</Text>
  </View>;
}

export const Divider = () => <View style={s.divider} />;

const s = StyleSheet.create({
  chip: { alignSelf: 'flex-start', borderRadius: 11, paddingHorizontal: 9, minHeight: 22, justifyContent: 'center' },
  chipText: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  delta: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, minHeight: 28, borderRadius: 14, marginTop: 10 },
  deltaText: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  hero: { backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 20, paddingVertical: 18, marginBottom: 10 },
  heroLabel: { fontSize: 14, fontWeight: '500', color: '#6E6E73' },
  heroValue: { fontSize: 44, lineHeight: 50, fontWeight: '800', color: '#000', letterSpacing: -1.4, fontVariant: ['tabular-nums'], marginTop: 2 },
  heroNote: { fontSize: 13, lineHeight: 18, color: '#8E8E93', marginTop: 10 },
  kpis: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  kpi: { flex: 1, minWidth: 0, backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 14, minHeight: 96 },
  kpiValue: { fontSize: 22, lineHeight: 27, fontWeight: '700', color: '#000', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  kpiLabel: { fontSize: 13, lineHeight: 17, color: '#6E6E73', marginTop: 2 },
  kpiDetail: { fontSize: 12, lineHeight: 16, color: '#8E8E93', marginTop: 2, fontVariant: ['tabular-nums'] },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 18, marginBottom: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  cardTitle: { flex: 1, fontSize: 19, lineHeight: 24, fontWeight: '700', color: '#000', letterSpacing: -0.4 },
  cardSubtitle: { fontSize: 14, lineHeight: 19, color: '#6E6E73', marginTop: 4 },
  muted: { fontSize: 14, lineHeight: 20, color: '#8E8E93', marginTop: 10 },
  section: { fontSize: 13, fontWeight: '600', color: '#6E6E73', textTransform: 'uppercase', letterSpacing: 0.3, marginTop: 14, marginBottom: 8, marginHorizontal: 4 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 16 },
  barCol: { flex: 1, height: '100%', alignItems: 'center' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '70%', maxWidth: 34, borderRadius: 6 },
  barDense: { width: '86%', borderRadius: 3 },
  barLabel: { fontSize: 11, color: '#8E8E93', marginTop: 8, fontVariant: ['tabular-nums'] },
  barLabelActive: { color: ACCENT_BLUE, fontWeight: '700' },
  meter: { marginTop: 14 },
  meterGap: {},
  meterTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  meterLabel: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 21, fontWeight: '500', color: '#000' },
  meterValue: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: '#000', fontVariant: ['tabular-nums'] },
  meterDetail: { minWidth: 36, textAlign: 'right', fontSize: 14, color: '#8E8E93', fontVariant: ['tabular-nums'] },
  track: { height: 5, borderRadius: 3, backgroundColor: '#EFEFEC', overflow: 'hidden', marginTop: 8 },
  fill: { height: '100%', borderRadius: 3 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', minHeight: 28 },
  kvLabel: { fontSize: 15, color: '#6E6E73' },
  kvValue: { fontSize: 15, color: '#000', fontVariant: ['tabular-nums'] },
  kvStrong: { fontWeight: '700' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E2E2DE' },
});
