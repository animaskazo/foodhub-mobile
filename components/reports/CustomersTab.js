import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Star } from 'lucide-react-native';
import { ACCENT_BLUE, ACCENT_BLUE_MUTED } from '../../lib/colors';
import { fmtMoney, getOrderById } from '../../lib/store';
import { requestOpenOrder } from '../../lib/newOrderAlerts';
import { abbreviateName, customerStats, daysAgoPhrase, reviewSummary } from '../../lib/reportData';
import { Bone } from '../Skeleton';
import { CHIP, Chip, Divider, Empty, Kpi, KpiRow, ReportCard, Unavailable, pct, plural } from './ReportUI';

const STAR = '#E3A008';
const decimal = value => value.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const initials = name => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '·';
};

function Stars({ value, size = 15 }) {
  return <View style={s.stars} accessible={false}>
    {[1, 2, 3, 4, 5].map(index => <Star key={index} size={size} color={STAR} strokeWidth={1.8}
      fill={value >= index - 0.25 ? STAR : 'transparent'} />)}
  </View>;
}

// Abre el pedido de la reseña en Pedidos (mismo camino que el aviso de pedido nuevo).
function useOpenOrder() {
  const [opening, setOpening] = useState(null);
  const open = async orderId => {
    if (!orderId || opening) return;
    setOpening(orderId);
    try {
      const order = await getOrderById(orderId);
      if (order) {
        router.navigate({ pathname: '/', params: { section: 'sales' } });
        setTimeout(() => requestOpenOrder(order), 250);
      }
    } catch {
      // Sin conexión: se queda en Reportes.
    } finally {
      setOpening(null);
    }
  };
  return { open, opening };
}

export default function CustomersTab({ loading, bounds, current, previous, extras, extrasLoading }) {
  const history = extras?.history;
  const reviews = extras?.reviews;
  const waiting = loading || (extrasLoading && !extras);
  const { open, opening } = useOpenOrder();
  const report = useMemo(() => {
    const now = customerStats(current, history?.data, bounds.start);
    const before = customerStats(previous, history?.data, bounds.previousStart);
    return { now, before, reviews: reviewSummary(reviews?.data) };
  }, [current, previous, history, reviews, bounds]);
  const { now, before, reviews: rating } = report;
  const uniqueDiff = before.unique ? now.unique - before.unique : null;
  const returnPts = now.returningRate != null && before.returningRate != null ? Math.round((now.returningRate - before.returningRate) * 100) : null;
  const ratingMax = Math.max(...rating.distribution.map(row => row.count), 1);
  const headline = now.returning.share > 0.5 && now.returning.count < now.fresh.count
    ? 'Los recurrentes son menos, pero dejan más de la mitad de las ventas.'
    : now.returning.share > 0.5 ? 'Los clientes que vuelven dejan la mayor parte de las ventas.'
      : 'La mayor parte de las ventas viene de clientes nuevos.';

  return <>
    <KpiRow>
      <Kpi loading={loading} value={now.unique.toLocaleString('es-CL')} label="Clientes"
        detail={uniqueDiff == null ? null : `${uniqueDiff > 0 ? '+' : uniqueDiff < 0 ? '−' : ''}${Math.abs(uniqueDiff)} vs anterior`}
        detailTone={uniqueDiff > 0 ? 'good' : uniqueDiff < 0 ? 'bad' : undefined} />
      <Kpi loading={waiting} value={history?.error ? '—' : now.returningRate == null ? '—' : pct(now.returningRate)} label="Vuelven"
        detail={history?.error ? 'No disponible' : returnPts == null ? null : `${returnPts > 0 ? '+' : returnPts < 0 ? '−' : ''}${Math.abs(returnPts)} pts`}
        detailTone={returnPts > 0 ? 'good' : returnPts < 0 ? 'bad' : undefined} />
      <Kpi loading={loading} value={fmtMoney(now.averageSpend)} label="Gasto prom." detail="por cliente" />
    </KpiRow>

    <ReportCard loading={waiting} title="Nuevos y recurrentes" subtitle={now.unique && !history?.error ? headline : null}>
      {waiting ? <View style={{ gap: 14, marginTop: 16 }}><Bone width="100%" height={10} radius={5} /><Bone width="100%" height={22} /><Bone width="100%" height={22} /></View>
        : history?.error ? <Unavailable />
          : now.unique ? <>
            <View style={s.split} accessible accessibilityLabel={`Nuevos ${pct(now.fresh.share)} de las ventas, recurrentes ${pct(now.returning.share)}`}>
              {now.fresh.share > 0 ? <View style={{ flex: now.fresh.share, backgroundColor: ACCENT_BLUE_MUTED }} /> : null}
              {now.returning.share > 0 ? <View style={{ flex: now.returning.share, backgroundColor: ACCENT_BLUE }} /> : null}
            </View>
            {[{ label: 'Nuevos', color: ACCENT_BLUE_MUTED, row: now.fresh }, { label: 'Recurrentes', color: ACCENT_BLUE, row: now.returning }].map((item, index) => <View key={item.label}>
              {index > 0 ? <Divider /> : null}
              <View style={s.legend} accessible accessibilityLabel={`${item.label}: ${plural(item.row.count, 'cliente', 'clientes')}, ${pct(item.row.share)} de las ventas`}>
                <View style={[s.swatch, { backgroundColor: item.color }]} />
                <Text style={s.legendLabel}>{item.label}</Text>
                <Text style={s.legendValue}>{item.row.count} · {pct(item.row.share)} de ventas</Text>
              </View>
            </View>)}
          </> : <Empty text="Aún no hay pedidos con cliente o teléfono en este período." />}
    </ReportCard>

    <ReportCard loading={loading} title="Mejores clientes">
      {loading ? <View style={{ gap: 14, marginTop: 14 }}><Bone width="100%" height={40} /><Bone width="100%" height={40} /></View>
        : now.top.length ? now.top.map((customer, index) => <View key={customer.key}>
          {index > 0 ? <Divider /> : null}
          <View style={s.customer} accessible accessibilityLabel={`${abbreviateName(customer.name)}: ${plural(customer.orders, 'pedido', 'pedidos')}, último ${daysAgoPhrase(customer.last)}, total ${fmtMoney(customer.total)}`}>
            <View style={s.avatar}><Text style={s.avatarText}>{initials(customer.name)}</Text></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.customerName} numberOfLines={1}>{abbreviateName(customer.name)}</Text>
              <Text style={s.customerSub} numberOfLines={1}>{plural(customer.orders, 'pedido', 'pedidos')} · último {daysAgoPhrase(customer.last)}</Text>
            </View>
            <Text style={s.customerTotal}>{fmtMoney(customer.total)}</Text>
          </View>
        </View>) : <Empty text="Aún no hay clientes identificados en este período." />}
    </ReportCard>

    <ReportCard loading={waiting} title="Reseñas"
      accessory={rating.average != null ? <View style={s.ratingBadge}><Text style={s.ratingBadgeText}>{decimal(rating.average)}</Text><Star size={16} color={ACCENT_BLUE} fill={ACCENT_BLUE} /></View> : null}>
      {waiting ? <Bone width="100%" height={110} style={{ marginTop: 14 }} />
        : reviews?.error ? <Unavailable />
          : rating.total ? <>
            <View style={s.reviewTop}>
              <View style={s.reviewScore} accessible accessibilityLabel={`Promedio ${decimal(rating.average)} de 5, ${plural(rating.total, 'reseña', 'reseñas')}`}>
                <Text style={s.score}>{decimal(rating.average)}</Text>
                <Stars value={rating.average} />
                <Text style={s.reviewCount}>{plural(rating.total, 'reseña', 'reseñas')}</Text>
              </View>
              <View style={s.distribution}>
                {rating.distribution.map(row => <View key={row.stars} style={s.distRow} accessible accessibilityLabel={`${row.stars} estrellas: ${row.count}`}>
                  <Text style={s.distLabel}>{row.stars}</Text>
                  <View style={s.distTrack}><View style={[s.distFill, { width: `${(row.count / ratingMax) * 100}%` }]} /></View>
                  <Text style={s.distCount}>{row.count}</Text>
                </View>)}
              </View>
            </View>
            {rating.low ? <View style={s.lowReview}>
              <View style={s.lowHead}>
                <Text style={s.lowTitle} numberOfLines={1}>{rating.low.order_number ? `Pedido #${rating.low.order_number} · ` : ''}{plural(rating.low.rating, 'estrella', 'estrellas')}</Text>
                <Chip tone="danger" label="Por revisar" />
              </View>
              {rating.low.comment ? <Text style={s.lowComment}>“{rating.low.comment.trim()}”</Text> : <Text style={s.lowComment}>Sin comentario.</Text>}
              {rating.low.order_id ? <Pressable onPress={() => open(rating.low.order_id)} hitSlop={8} accessibilityRole="link"
                accessibilityLabel={`Ver pedido ${rating.low.order_number || ''}`} style={({ pressed }) => [s.lowLink, pressed && { opacity: 0.5 }]}>
                {opening ? <ActivityIndicator size="small" color={ACCENT_BLUE} /> : <Text style={s.lowLinkText}>Ver pedido</Text>}
              </Pressable> : null}
            </View> : null}
          </> : <Empty text="Aún no hay reseñas en este período." />}
    </ReportCard>

    {!loading && current.length ? <Text style={s.footnote}>
      {`Incluye los pedidos con cliente o teléfono: ${pct(now.coverage)} del período. La venta de mostrador sin datos no se cuenta.`}
    </Text> : null}
  </>;
}

const s = StyleSheet.create({
  split: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 3, marginTop: 16, marginBottom: 6 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  legendLabel: { flex: 1, fontSize: 16, color: '#000' },
  legendValue: { fontSize: 15, color: '#6E6E73', fontVariant: ['tabular-nums'] },
  customer: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingVertical: 8 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: CHIP.info.bg, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 14, fontWeight: '700', color: ACCENT_BLUE },
  customerName: { fontSize: 16, lineHeight: 21, fontWeight: '500', color: '#000' },
  customerSub: { fontSize: 14, lineHeight: 19, color: '#8E8E93', fontVariant: ['tabular-nums'] },
  customerTotal: { fontSize: 17, fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  ratingBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingBadgeText: { fontSize: 19, fontWeight: '700', color: ACCENT_BLUE, fontVariant: ['tabular-nums'] },
  stars: { flexDirection: 'row', gap: 2 },
  reviewTop: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 14 },
  reviewScore: { alignItems: 'center', gap: 4, minWidth: 104 },
  score: { fontSize: 46, lineHeight: 52, fontWeight: '800', color: '#000', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  reviewCount: { fontSize: 13, color: '#8E8E93' },
  distribution: { flex: 1, gap: 6 },
  distRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  distLabel: { width: 10, fontSize: 13, color: '#6E6E73', fontVariant: ['tabular-nums'] },
  distTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: '#EFEFEC', overflow: 'hidden' },
  distFill: { height: '100%', borderRadius: 3, backgroundColor: STAR },
  distCount: { minWidth: 22, textAlign: 'right', fontSize: 13, color: '#6E6E73', fontVariant: ['tabular-nums'] },
  lowReview: { backgroundColor: '#FDF3F3', borderRadius: 16, padding: 14, marginTop: 16, gap: 6 },
  lowHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lowTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: '#000' },
  lowComment: { fontSize: 15, lineHeight: 21, color: '#3C3C43' },
  lowLink: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  lowLinkText: { fontSize: 15, fontWeight: '600', color: ACCENT_BLUE },
  footnote: { fontSize: 13, lineHeight: 18, color: '#8E8E93', paddingHorizontal: 6, marginTop: 2 },
});
