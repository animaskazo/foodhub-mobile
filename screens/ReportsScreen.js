import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, ChevronUp, TrendingDown, TrendingUp } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from '../components/ScreenHeader';
import DateRangeFilter from '../components/DateRangeFilter';
import { Bone, SkeletonSlot } from '../components/Skeleton';
import { summarizeChannels, summarizeHours } from '../components/DashboardAnalytics';
import SalesBreakdownCard from '../components/SalesBreakdownCard';
import { TAB_BAR_CLEARANCE } from '../components/TabBar';
import { getMyStore, fmtMoney } from '../lib/store';
import { getReport } from '../lib/reports';
import { presetRange, rangeBounds, rangeLabel } from '../lib/dateRange';
import { summarizePaymentMethods } from '../lib/paymentSummary';
import { cashStatus, salesByDay, salesByHour, shiftRows, summarizeReport, topProducts } from '../lib/reportData';
import { ACCENT_BLUE, ACCENT_BLUE_MUTED } from '../lib/colors';
import { SCREEN_BACKGROUND } from '../lib/surfaces';

const WEEKDAY = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric' });
const WEEKDAY_LONG_FMT = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });
const WEEKDAY_LONG = { format: date => { const t = WEEKDAY_LONG_FMT.format(date).replace(/,/g, '').replace(/\./g, ''); return t.charAt(0).toUpperCase() + t.slice(1); } };
const TIME = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const pct = value => `${Math.round(value * 100)}%`;
const signedMoney = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${fmtMoney(Math.abs(value))}`;

// Tarjeta blanca con título y, opcionalmente, un dato destacado a la derecha.
function Card({ title, value, caption, children, loading }) {
  return <View style={s.card} accessibilityState={{ busy: loading }}>
    <View style={s.cardHead}>
      <Text style={s.cardTitle} accessibilityRole="header">{title}</Text>
      {value != null ? <SkeletonSlot loading={loading} placeholder={<Bone width={70} height={17} />}>
        <Text style={s.cardValue} numberOfLines={1}>{value}</Text>
      </SkeletonSlot> : null}
    </View>
    {caption ? <SkeletonSlot loading={loading} placeholder={<Bone width="60%" height={12} style={{ marginTop: 4 }} />}>
      <Text style={s.cardCaption}>{caption}</Text>
    </SkeletonSlot> : null}
    {children}
  </View>;
}

// Barras verticales: la destacada en azul sólido, el resto en azul suave (como el Resumen).
function Bars({ items, highlight, label, loading, height = 120 }) {
  const max = Math.max(...items.map(item => item.value), 0);
  if (loading) {
    return <View style={[s.bars, { height }]}>{[45, 70, 55, 90, 60, 80, 50].map((h, i) =>
      <View key={i} style={s.barCol}><View style={s.barTrack}><Bone width="62%" height={`${h}%`} radius={4} /></View><Bone width={14} height={9} style={{ marginTop: 6 }} /></View>)}</View>;
  }
  const dense = items.length > 14;
  return <View style={[s.bars, { height }]}>
    {items.map((item, index) => {
      const active = highlight === item.key;
      const showLabel = !dense || index % Math.ceil(items.length / 8) === 0 || active;
      return <View key={item.key} style={s.barCol} accessible accessibilityLabel={label(item)}>
        <View style={s.barTrack}>
          <View style={[s.bar, dense && s.barThin, {
            height: max ? `${Math.max((item.value / max) * 100, item.value ? 4 : 1.5)}%` : 2,
            backgroundColor: active ? ACCENT_BLUE : ACCENT_BLUE_MUTED,
          }]} />
        </View>
        <Text style={[s.barLabel, active && s.barLabelActive]} numberOfLines={1}>{showLabel ? item.short : ' '}</Text>
      </View>;
    })}
  </View>;
}

function Kpi({ label, value, detail, tone, loading }) {
  return <View style={s.kpi} accessible={!loading} accessibilityLabel={`${label}: ${value}${detail ? `, ${detail}` : ''}`}>
    <SkeletonSlot loading={loading} placeholder={<Bone width="70%" height={22} style={{ marginTop: 2 }} />}>
      <Text style={[s.kpiValue, tone === 'warning' && s.warning]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </SkeletonSlot>
    <Text style={s.kpiLabel} numberOfLines={1}>{label}</Text>
    {detail ? <SkeletonSlot loading={loading} placeholder={<Bone width="50%" height={10} style={{ marginTop: 3 }} />}>
      <Text style={[s.kpiDetail, tone === 'warning' && s.warning]} numberOfLines={1}>{detail}</Text>
    </SkeletonSlot> : null}
  </View>;
}

const STATUS_STYLE = {
  ok: { bg: '#EAF8EE', fg: '#1E7B34' },
  short: { bg: '#FDECEC', fg: '#C4161C' },
  over: { bg: '#FFF4E5', fg: '#B25000' },
  neutral: { bg: '#F2F2F0', fg: '#6E6E73' },
  open: { bg: '#E8EEFC', fg: ACCENT_BLUE },
};

function KV({ label, value, strong }) {
  return <View style={s.kv}><Text style={s.kvLabel}>{label}</Text><Text style={[s.kvValue, strong && s.kvStrong]}>{value}</Text></View>;
}

// Turno de caja: fecha, horario, ventas y estado del cuadre. Al tocar, el detalle del arqueo.
function ShiftRow({ row, last, expanded, onToggle }) {
  const status = row.open ? { tone: 'open', label: 'En curso' } : cashStatus(row.diff);
  const tone = STATUS_STYLE[status.tone];
  const start = new Date(row.start);
  const hours = `${TIME.format(start)}–${row.end ? TIME.format(new Date(row.end)) : 'ahora'}`;
  const chip = `${status.label}${!row.open && row.diff != null && Math.round(row.diff) !== 0 ? ` ${signedMoney(row.diff)}` : ''}`;
  return <View style={[s.shift, !last && s.divider]}>
    <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded }}
      accessibilityLabel={`Turno del ${WEEKDAY_LONG.format(start)}, ${hours}. Ventas ${fmtMoney(row.total)}. ${chip}`}
      style={({ pressed }) => [s.shiftHead, pressed && s.pressed]}>
      <View style={s.shiftText}>
        <Text style={s.shiftDate}>{WEEKDAY_LONG.format(start)}</Text>
        <Text style={s.shiftHours}>{hours} · {row.orderCount} {row.orderCount === 1 ? 'pedido' : 'pedidos'}</Text>
      </View>
      <View style={s.shiftRight}>
        <Text style={s.shiftTotal}>{fmtMoney(row.total)}</Text>
        <View style={[s.chip, { backgroundColor: tone.bg }]}><Text style={[s.chipText, { color: tone.fg }]} numberOfLines={1}>{chip}</Text></View>
      </View>
      {expanded ? <ChevronUp size={18} color="#C4C4C7" /> : <ChevronDown size={18} color="#C4C4C7" />}
    </Pressable>
    {expanded && <View style={s.shiftDetail}>
      <KV label="Fondo inicial" value={fmtMoney(row.starting)} />
      <KV label="Efectivo cobrado" value={fmtMoney(row.methods.cash)} />
      <KV label="Efectivo esperado" value={fmtMoney(row.expectedCash)} strong />
      <KV label="Efectivo declarado" value={row.declared == null ? '—' : fmtMoney(row.declared)} />
      {!row.open && row.diff != null && <KV label="Diferencia" value={signedMoney(row.diff)} strong />}
      <View style={s.detailGap} />
      {row.methods.card > 0 && <KV label="Tarjeta" value={fmtMoney(row.methods.card)} />}
      {row.methods.transfer > 0 && <KV label="Transferencia" value={fmtMoney(row.methods.transfer)} />}
      {row.methods.online > 0 && <KV label="En línea" value={fmtMoney(row.methods.online)} />}
    </View>}
  </View>;
}

async function fetchReport(bounds, force = false) {
  const { branchIds, org } = await getMyStore(force ? { forceRefresh: true } : undefined);
  return getReport({ branchIds, organizationId: org.id, bounds }, { forceRefresh: force });
}

// Reportes: lo que el dueño mira desde el teléfono. Mismos cálculos que la web
// (Reportes) y que el Resumen de la app, sobre el período elegido.
export default function ReportsScreen({ active, initialData, initialExpanded = null }) {
  const [period, setPeriod] = useState(() => presetRange(7));
  const [data, setData] = useState(initialData || null);
  const [loading, setLoading] = useState(!initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [openShift, setOpenShift] = useState(initialExpanded);

  const range = useMemo(() => (period.days ? presetRange(period.days) : period), [period]);
  const bounds = useMemo(() => rangeBounds(range), [range]);

  // Carga al activar la pestaña o cambiar el período; setState solo en las respuestas.
  useEffect(() => {
    if (!active || initialData) return undefined;
    let live = true;
    fetchReport(bounds)
      .then(next => { if (live) { setData(next); setError(''); } },
        err => { if (live) setError(err?.message || 'No se pudieron cargar los reportes.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [active, bounds, initialData]);

  const refresh = () => {
    setRefreshing(true);
    fetchReport(bounds, true)
      .then(next => { setData(next); setError(''); },
        err => setError(err?.message || 'No se pudieron cargar los reportes.'))
      .finally(() => setRefreshing(false));
  };

  const changePeriod = next => {
    setLoading(true);
    setOpenShift(null);
    setPeriod(next);
  };

  const report = useMemo(() => {
    const orders = data?.orders || [];
    const start = Date.parse(bounds.start);
    const current = orders.filter(order => Date.parse(order.created_at) >= start);
    return {
      summary: summarizeReport(orders, bounds),
      top: topProducts(current),
      hours: salesByHour(current),
      days: salesByDay(current, range),
      channels: summarizeChannels(current),
      methods: summarizePaymentMethods(current),
      shifts: shiftRows(data?.shifts || [], orders),
      current,
    };
  }, [data, bounds, range]);

  const busy = loading && !refreshing;
  const { summary, top, hours, days, shifts } = report;
  const up = summary.change != null && summary.change >= 0;
  const TrendIcon = up ? TrendingUp : TrendingDown;
  const topMax = Math.max(...top.map(item => item.qty), 1);
  const cancelWarning = summary.cancelRate >= 0.05 && summary.cancelled > 0;

  return <View style={s.container}>
    <ScreenHeader title="Reportes" />
    <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <View style={s.filterRow}>
        <DateRangeFilter value={period} onChange={changePeriod} />
      </View>
      {error ? <Text style={s.error}>{error}</Text> : null}

      <View style={s.hero} accessibilityState={{ busy }}>
        <Text style={s.heroLabel}>Ventas · {rangeLabel(period)}</Text>
        <SkeletonSlot loading={busy} placeholder={<Bone width="65%" height={38} style={{ marginTop: 4 }} />}>
          <Text style={s.heroValue} numberOfLines={1} adjustsFontSizeToFit>{fmtMoney(summary.revenue)}</Text>
        </SkeletonSlot>
        <SkeletonSlot loading={busy} placeholder={<Bone width="55%" height={22} radius={11} style={{ marginTop: 8 }} />}>
          {summary.change == null
            ? <Text style={s.heroNote}>Sin ventas en el período anterior para comparar.</Text>
            : <View style={[s.delta, { backgroundColor: up ? '#EAF8EE' : '#FDECEC' }]}>
              <TrendIcon size={15} color={up ? '#1E7B34' : '#C4161C'} />
              <Text style={[s.deltaText, { color: up ? '#1E7B34' : '#C4161C' }]}>
                {`${up ? '+' : '−'}${pct(Math.abs(summary.change))} vs período anterior`}
              </Text>
            </View>}
        </SkeletonSlot>
      </View>

      <View style={s.kpis}>
        <Kpi label="Pedidos" value={summary.count.toLocaleString('es-CL')} loading={busy} />
        <Kpi label="Ticket prom." value={fmtMoney(summary.ticket)} loading={busy} />
        <Kpi label="Cancelados" value={summary.cancelled.toLocaleString('es-CL')} loading={busy}
          detail={summary.totalOrders ? `${pct(summary.cancelRate)} del total` : null} tone={cancelWarning ? 'warning' : undefined} />
      </View>

      <Card title={days.weekly ? 'Ventas por semana' : 'Ventas por día'} loading={busy}
        caption={days.best ? `${days.weekly ? 'Mejor semana' : 'Mejor día'}: ${WEEKDAY.format(days.best.date)} · ${fmtMoney(days.best.revenue)}` : 'Aún no hay ventas en este período.'}>
        <Bars loading={busy} highlight={days.best?.key}
          items={days.buckets.map(bucket => ({ key: bucket.key, value: bucket.revenue, short: days.weekly || days.buckets.length > 7 ? String(bucket.date.getDate()) : WEEKDAY.format(bucket.date).split(' ')[0] }))}
          label={item => `${item.key}: ${fmtMoney(item.value)}`} />
      </Card>

      <Card title="Hora pico" value={hours.peak ? `${String(hours.peak.hour).padStart(2, '0')}:00` : null} loading={busy}
        caption={hours.peak ? `Más pedidos entre las ${hours.peak.hour}:00 y las ${hours.peak.hour + 1}:00 (${hours.peak.count}). Útil para armar los turnos.` : 'Aún no hay pedidos en este período.'}>
        {hours.hours.length || busy ? <Bars loading={busy} highlight={hours.peak?.hour} height={100}
          items={hours.hours.map(slot => ({ key: slot.hour, value: slot.count, short: String(slot.hour) }))}
          label={item => `${item.key}:00, ${item.value} pedidos`} /> : null}
      </Card>

      <Card title="Más vendidos" loading={busy} caption={!busy && !top.length ? 'Aún no hay ventas en este período.' : null}>
        {busy ? [0, 1, 2].map(i => <View key={i} style={s.topRow}><Bone width={18} height={14} /><View style={{ flex: 1, gap: 6 }}><Bone width="60%" height={14} /><Bone width="100%" height={4} /></View></View>)
          : top.map((item, index) => <View key={item.name} style={s.topRow} accessible
            accessibilityLabel={`${index + 1}. ${item.name}: ${item.qty} vendidos, ${fmtMoney(item.revenue)}`}>
            <Text style={s.rank}>{index + 1}</Text>
            <View style={s.topBody}>
              <View style={s.topLine}>
                <Text style={s.topName} numberOfLines={1}>{item.name}</Text>
                <Text style={s.topQty}>{item.qty}</Text>
              </View>
              <View style={s.topLine}>
                <View style={s.topTrack}><View style={[s.topFill, { width: `${Math.max((item.qty / topMax) * 100, 3)}%` }]} /></View>
                <Text style={s.topAmount}>{fmtMoney(item.revenue)}</Text>
              </View>
            </View>
          </View>)}
      </Card>

      <SalesBreakdownCard channels={report.channels} methods={report.methods} hours={summarizeHours(report.current)} loading={busy} />

      <Text style={s.sectionTitle} accessibilityRole="header">Turnos de caja</Text>
      <View style={s.group}>
        {busy ? <View style={s.shift}><Bone width="50%" height={16} /><Bone width="35%" height={12} style={{ marginTop: 6 }} /></View>
          : shifts.length ? shifts.map((row, index) => <ShiftRow key={row.id} row={row} last={index === shifts.length - 1}
            expanded={openShift === row.id}
            onToggle={() => { Haptics.selectionAsync().catch(() => {}); setOpenShift(openShift === row.id ? null : row.id); }} />)
          : <Text style={s.emptyShift}>No hay turnos en este período. Aparecen al abrir o cerrar caja desde el punto de venta.</Text>}
      </View>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingBottom: TAB_BAR_CLEARANCE + 16 },
  filterRow: { flexDirection: 'row', marginTop: 12, marginBottom: 12 },
  error: { color: '#D70015', fontSize: 13, marginBottom: 12 },
  hero: { backgroundColor: '#fff', borderRadius: 20, padding: 18, marginBottom: 12 },
  heroLabel: { fontSize: 13, fontWeight: '600', color: '#6E6E73' },
  heroValue: { fontSize: 38, lineHeight: 44, fontWeight: '800', color: '#111', letterSpacing: -1, fontVariant: ['tabular-nums'], marginTop: 2 },
  heroNote: { fontSize: 13, color: '#8E8E93', marginTop: 8 },
  delta: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 26, borderRadius: 13, marginTop: 8 },
  deltaText: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  kpis: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  kpi: { flex: 1, minWidth: 0, backgroundColor: '#fff', borderRadius: 16, padding: 12, minHeight: 84 },
  kpiValue: { fontSize: 20, lineHeight: 25, fontWeight: '700', color: '#111', fontVariant: ['tabular-nums'] },
  kpiLabel: { fontSize: 12, color: '#6E6E73', marginTop: 2 },
  kpiDetail: { fontSize: 11, color: '#8E8E93', marginTop: 2 },
  warning: { color: '#B25000' },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 16, marginBottom: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: '#111', letterSpacing: -0.3 },
  cardValue: { fontSize: 17, fontWeight: '700', color: ACCENT_BLUE, fontVariant: ['tabular-nums'] },
  cardCaption: { fontSize: 13, lineHeight: 18, color: '#6E6E73', marginTop: 4 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, marginTop: 14 },
  barCol: { flex: 1, height: '100%', alignItems: 'center' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '62%', maxWidth: 28, borderRadius: 4 },
  barThin: { width: '80%' },
  barLabel: { fontSize: 10, color: '#8E8E93', marginTop: 6, fontVariant: ['tabular-nums'] },
  barLabelActive: { color: ACCENT_BLUE, fontWeight: '700' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
  rank: { width: 18, fontSize: 15, fontWeight: '700', color: '#8E8E93', textAlign: 'center', fontVariant: ['tabular-nums'] },
  topBody: { flex: 1, minWidth: 0, gap: 6 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topName: { flex: 1, fontSize: 15, fontWeight: '600', color: '#111' },
  topQty: { fontSize: 15, fontWeight: '700', color: '#111', fontVariant: ['tabular-nums'] },
  topTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: '#F0F0EE', overflow: 'hidden' },
  topFill: { height: '100%', borderRadius: 2, backgroundColor: ACCENT_BLUE },
  topAmount: { fontSize: 13, color: '#6E6E73', fontVariant: ['tabular-nums'], minWidth: 72, textAlign: 'right' },
  breakdown: { marginBottom: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: '#6E6E73', textTransform: 'uppercase', letterSpacing: 0.2, marginTop: 12, marginBottom: 8, marginHorizontal: 4 },
  group: { backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden' },
  shift: { paddingHorizontal: 16 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  shiftHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingVertical: 10 },
  pressed: { opacity: 0.6 },
  shiftText: { flex: 1, minWidth: 0 },
  shiftDate: { fontSize: 15, fontWeight: '600', color: '#111' },
  shiftHours: { fontSize: 13, color: '#8E8E93', marginTop: 2, fontVariant: ['tabular-nums'] },
  shiftRight: { alignItems: 'flex-end', gap: 4 },
  shiftTotal: { fontSize: 15, fontWeight: '700', color: '#111', fontVariant: ['tabular-nums'] },
  chip: { borderRadius: 10, paddingHorizontal: 8, height: 20, justifyContent: 'center' },
  chipText: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  shiftDetail: { paddingBottom: 14, gap: 6 },
  detailGap: { height: 4 },
  kv: { flexDirection: 'row', justifyContent: 'space-between' },
  kvLabel: { fontSize: 14, color: '#6E6E73' },
  kvValue: { fontSize: 14, color: '#111', fontVariant: ['tabular-nums'] },
  kvStrong: { fontWeight: '700' },
  emptyShift: { fontSize: 14, lineHeight: 19, color: '#8E8E93', padding: 16 },
});
