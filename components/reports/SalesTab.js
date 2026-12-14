import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ACCENT_BLUE } from '../../lib/colors';
import { fmtMoney } from '../../lib/store';
import { rangeLabel } from '../../lib/dateRange';
import { summarizeChannels } from '../DashboardAnalytics';
import { onlineConversion, previousLabel, salesByDay, salesByHour, summarizeReport, topProducts } from '../../lib/reportData';
import { Bone } from '../Skeleton';
import { Empty, Hero, Kpi, KpiRow, MeterRow, ReportCard, VBars, signedPct } from './ReportUI';

const WEEKDAY_SHORT = new Intl.DateTimeFormat('es-CL', { weekday: 'short' });
const WEEKDAY_LONG = new Intl.DateTimeFormat('es-CL', { weekday: 'long', day: 'numeric' });
const DAY_MONTH = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' });
const clean = text => text.replace(/\./g, '').replace(/,/g, '');

export const periodPhrase = period => {
  const label = rangeLabel(period);
  return label.charAt(0).toLowerCase() + label.slice(1);
};

// Variación como píldora: verde si sube, rojo si baja.
export function deltaOf(change, range) {
  if (change == null) return null;
  const rounded = Math.round(change * 100);
  return { tone: rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat', text: `${signedPct(change)} ${previousLabel(range)}` };
}

export default function SalesTab({ loading, period, range, bounds, current, orders, extras, extrasLoading }) {
  const report = useMemo(() => {
    const summary = summarizeReport(orders, bounds);
    const previousTicket = (() => {
      const prev = summarizeReport(orders, { previousStart: bounds.previousStart, start: bounds.previousStart, end: bounds.start });
      return prev.ticket;
    })();
    return {
      summary,
      ticketChange: previousTicket > 0 && summary.ticket > 0 ? (summary.ticket - previousTicket) / previousTicket : null,
      days: salesByDay(current, range),
      hours: salesByHour(current),
      top: topProducts(current),
      channels: summarizeChannels(current),
    };
  }, [orders, bounds, current, range]);

  const { summary, ticketChange, days, hours, top, channels } = report;
  const visits = extras?.visits;
  const conversion = visits?.data != null ? onlineConversion(current, visits.data) : null;
  const singleDay = days.buckets.length === 1;
  const topMax = Math.max(...top.map(item => item.qty), 1);
  const channelMax = Math.max(...channels.map(item => item.revenue), 1);

  // Hoy: por hora. Hasta 7 días: día de la semana. Más: número de día o inicio de semana.
  const trend = singleDay
    ? {
      title: 'Ventas por hora',
      caption: hours.peak ? `Más ventas a las ${hours.peak.hour}:00 · ${fmtMoney(hours.peak.revenue)}` : 'Aún no hay ventas hoy.',
      highlight: hours.peak?.hour,
      items: hours.hours.map(slot => ({ key: slot.hour, value: slot.revenue, label: String(slot.hour), a11y: `${slot.hour}:00, ${fmtMoney(slot.revenue)}` })),
    }
    : {
      title: days.weekly ? 'Ventas por semana' : 'Ventas por día',
      caption: days.best
        ? `${days.weekly ? `Mejor semana: desde el ${clean(DAY_MONTH.format(days.best.date))}` : `Mejor día: ${clean(WEEKDAY_LONG.format(days.best.date))}`} · ${fmtMoney(days.best.revenue)}`
        : 'Aún no hay ventas en este período.',
      highlight: days.best?.key,
      items: days.buckets.map(bucket => ({
        key: bucket.key,
        value: bucket.revenue,
        label: !days.weekly && days.buckets.length <= 7 ? clean(WEEKDAY_SHORT.format(bucket.date)) : String(bucket.date.getDate()),
        a11y: `${days.weekly ? 'Semana del ' : ''}${clean(DAY_MONTH.format(bucket.date))}: ${fmtMoney(bucket.revenue)}`,
      })),
    };

  return <>
    <Hero loading={loading} label={`Ventas netas · ${periodPhrase(period)}`} value={fmtMoney(summary.revenue)}
      delta={deltaOf(summary.change, range)} note="Sin ventas en el período anterior para comparar." />

    <KpiRow>
      <Kpi loading={loading} value={summary.count.toLocaleString('es-CL')} label="Pedidos" />
      <Kpi loading={loading} value={fmtMoney(summary.ticket)} label="Ticket prom."
        detail={ticketChange != null ? signedPct(ticketChange) : null}
        detailTone={ticketChange > 0.005 ? 'good' : ticketChange < -0.005 ? 'bad' : undefined} />
      <Kpi loading={loading || (extrasLoading && !visits)} label="Conversión web"
        value={conversion?.rate != null ? `${(conversion.rate * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%` : '—'}
        detail={visits?.error ? 'No disponible' : conversion ? (conversion.visits ? `${conversion.visits.toLocaleString('es-CL')} visitas` : 'Sin visitas registradas') : null} />
    </KpiRow>

    <ReportCard loading={loading} title={trend.title} subtitle={trend.caption}>
      {loading || trend.items.length ? <VBars loading={loading} items={trend.items} highlight={trend.highlight} /> : null}
    </ReportCard>

    <ReportCard loading={loading} title="Más vendidos" subtitle="Por unidades. Sin extras ni modificadores.">
      {loading ? [0, 1, 2].map(i => <View key={i} style={s.topRow}><Bone width={14} height={16} /><View style={{ flex: 1, gap: 8 }}><Bone width="58%" height={15} /><Bone width="100%" height={5} /></View></View>)
        : top.length ? top.map((item, index) => <View key={item.name} style={s.topRow} accessible
          accessibilityLabel={`${index + 1}. ${item.name}: ${item.qty} vendidos, ${fmtMoney(item.revenue)}`}>
          <Text style={s.rank}>{index + 1}</Text>
          <View style={s.topBody}>
            <View style={s.topLine}>
              <Text style={s.topName} numberOfLines={1}>{item.name}</Text>
              <Text style={s.topQty}>{item.qty.toLocaleString('es-CL')}</Text>
            </View>
            <View style={s.topLine}>
              <View style={s.topTrack}><View style={[s.topFill, { width: `${Math.max((item.qty / topMax) * 100, 3)}%` }]} /></View>
              <Text style={s.topAmount}>{fmtMoney(item.revenue)}</Text>
            </View>
          </View>
        </View>)
        : <Empty text="Aún no hay ventas en este período." />}
    </ReportCard>

    <ReportCard loading={loading} title="Por canal">
      {loading ? <View style={{ gap: 16, marginTop: 14 }}><Bone width="100%" height={30} /><Bone width="100%" height={30} /></View>
        : channels.length ? channels.map((channel, index) => <MeterRow key={channel.key} last={index === channels.length - 1}
          label={channel.label} value={fmtMoney(channel.revenue)} detail={`${channel.percent}%`} ratio={channel.revenue / channelMax}
          a11y={`${channel.label}: ${fmtMoney(channel.revenue)}, ${channel.percent}% de las ventas, ${channel.count} pedidos`} />)
        : <Empty text="Aún no hay ventas en este período." />}
    </ReportCard>
  </>;
}

const s = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  rank: { width: 16, fontSize: 16, fontWeight: '600', color: '#8E8E93', textAlign: 'center', fontVariant: ['tabular-nums'] },
  topBody: { flex: 1, minWidth: 0, gap: 6 },
  topLine: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  topName: { flex: 1, fontSize: 16, lineHeight: 21, fontWeight: '600', color: '#000' },
  topQty: { fontSize: 16, fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  topTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: '#EFEFEC', overflow: 'hidden' },
  topFill: { height: '100%', borderRadius: 3, backgroundColor: ACCENT_BLUE },
  topAmount: { fontSize: 14, color: '#6E6E73', fontVariant: ['tabular-nums'], minWidth: 78, textAlign: 'right' },
});
