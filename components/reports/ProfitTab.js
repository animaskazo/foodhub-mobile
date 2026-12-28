import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TriangleAlert } from 'lucide-react-native';
import { ACCENT_BLUE, ACCENT_BLUE_MUTED } from '../../lib/colors';
import { fmtMoney } from '../../lib/store';
import { previousRangeOf } from '../../lib/reports';
import { discountsOf, periodExpenses, productMargins, profitOf, summarizeExpenses, summarizeReport } from '../../lib/reportData';
import { Bone } from '../Skeleton';
import { CHIP, Chip, Divider, Empty, Hero, Kpi, KpiRow, MeterRow, ReportCard, Unavailable, fmtCompact, pct, plural } from './ReportUI';
import { periodPhrase } from './SalesTab';

const VARIABLE_GOAL = 0.35;
const MIN_COST_COVERAGE = 0.5;
const NO_EXPENSES = 'Aún no registras gastos en este período. Los gastos se registran en la web.';

const signedMoney = value => `${value < 0 ? '−' : ''}${fmtMoney(Math.abs(value))}`;

const GROUPS = [
  { key: 'stars', label: 'Estrellas', tone: 'ok', text: 'Venden mucho y dejan buen margen' },
  { key: 'raise', label: 'Subir precio', tone: 'warning', text: 'Se venden mucho, margen bajo' },
  { key: 'promote', label: 'Promocionar', tone: 'info', text: 'Buen margen, venden poco' },
  { key: 'review', label: 'Revisar', tone: 'neutral', text: 'Poco margen y poca venta' },
];
const groupNames = list => !list.length ? '—' : list.length <= 2 ? list.map(item => item.name).join(' · ') : plural(list.length, 'producto', 'productos');

// Una línea de "De ventas a ganancia": monto con signo y su barra relativa a las ventas.
function FlowRow({ label, value, ratio, color, valueColor, strong, last }) {
  return <View style={[s.flow, !last && s.flowGap]} accessible accessibilityLabel={`${label}: ${signedMoney(value)}`}>
    <View style={s.flowTop}>
      <Text style={[s.flowLabel, strong && s.flowStrong]}>{label}</Text>
      <Text style={[s.flowValue, strong && s.flowStrong, valueColor && { color: valueColor }]}>{signedMoney(value)}</Text>
    </View>
    <View style={s.track}><View style={[s.fill, { width: `${Math.max(0, Math.min(1, ratio)) * 100}%`, backgroundColor: color }]} /></View>
  </View>;
}

export default function ProfitTab({ loading, period, range, bounds, current, orders, extras, extrasLoading }) {
  const expenses = extras?.expenses;
  const costs = extras?.costs;
  const waiting = loading || (extrasLoading && !extras);
  const report = useMemo(() => {
    const sales = summarizeReport(orders, bounds);
    const previousRange = previousRangeOf(range);
    const nowExpenses = summarizeExpenses(periodExpenses(expenses?.data, range));
    const beforeExpenses = summarizeExpenses(periodExpenses(expenses?.data, previousRange));
    const now = profitOf(sales.revenue, nowExpenses.total);
    const before = profitOf(sales.previous, beforeExpenses.total);
    return {
      revenue: sales.revenue,
      expenses: nowExpenses,
      ...now,
      marginChange: now.margin != null && before.margin != null && beforeExpenses.count > 0 ? now.margin - before.margin : null,
      discounts: discountsOf(current),
      margins: productMargins(current, costs?.data),
    };
  }, [orders, bounds, range, current, expenses, costs]);

  const { revenue, expenses: spent, profit, margin, marginChange, discounts, margins } = report;
  const hasExpenses = spent.count > 0;
  const variableShare = revenue > 0 ? spent.variable / revenue : null;
  const overGoal = variableShare != null && variableShare > VARIABLE_GOAL;
  const topCategory = spent.byCategory[0];
  const scale = Math.max(revenue, spent.total, 1);
  const points = marginChange != null ? Math.round(marginChange * 100) : null;
  const delta = margin == null ? null : {
    tone: points == null || points === 0 ? (profit >= 0 ? 'flat' : 'down') : points > 0 ? 'up' : 'down',
    text: `Margen ${pct(margin)}${points != null ? ` · ${points > 0 ? '+' : points < 0 ? '−' : ''}${Math.abs(points)} pts` : ''}`,
  };
  const categoryMax = Math.max(...spent.byCategory.map(item => item.total), 1);

  return <>
    <Hero loading={waiting} label={`Ganancia estimada · ${periodPhrase(period)}`}
      value={expenses?.error ? '—' : signedMoney(profit)}
      delta={expenses?.error || !hasExpenses ? null : delta}
      note={expenses?.error ? 'Los gastos no están disponibles por ahora.' : !hasExpenses ? 'Sin gastos registrados: es igual a las ventas.' : 'Sin ventas en el período.'} />

    <KpiRow>
      <Kpi loading={waiting} label="Gastos variables" value={expenses?.error || variableShare == null ? '—' : pct(variableShare)}
        valueTone={overGoal ? 'warning' : undefined}
        detail={`Meta ≤ ${pct(VARIABLE_GOAL)}`} detailTone={overGoal ? 'warning' : undefined} />
      <Kpi loading={loading} label="Descuentos" value={fmtCompact(discounts.total)}
        detail={discounts.total > 0 ? `Ofertas ${fmtCompact(discounts.products)} · cupones ${fmtCompact(discounts.coupons)}` : revenue > 0 ? 'Sin descuentos' : null} />
      <Kpi loading={waiting} label="Gastos" value={expenses?.error ? '—' : fmtCompact(spent.total)}
        detail={topCategory && spent.total > 0 ? `${topCategory.name} ${pct(topCategory.total / spent.total)}` : expenses?.error ? 'No disponible' : 'Sin gastos'} />
    </KpiRow>

    <ReportCard loading={waiting} title="De ventas a ganancia">
      {waiting ? <View style={{ gap: 18, marginTop: 16 }}>{[0, 1, 2, 3].map(i => <Bone key={i} width="100%" height={28} />)}</View>
        : expenses?.error ? <Unavailable />
          : <>
            <FlowRow label="Ventas netas" value={revenue} ratio={revenue / scale} color={ACCENT_BLUE} />
            <FlowRow label="Gastos fijos" value={-spent.fixed} ratio={spent.fixed / scale} color={ACCENT_BLUE_MUTED} />
            <FlowRow label="Gastos variables" value={-spent.variable} ratio={spent.variable / scale} color={ACCENT_BLUE_MUTED} />
            <FlowRow label="Ganancia" value={profit} ratio={Math.abs(profit) / scale} strong last
              color={profit >= 0 ? CHIP.ok.fg : CHIP.danger.fg} valueColor={profit >= 0 ? CHIP.ok.fg : CHIP.danger.fg} />
            {!hasExpenses ? <Empty text={NO_EXPENSES} /> : null}
          </>}
    </ReportCard>

    {!loading && discounts.topProducts.length ? <ReportCard title="Productos en oferta"
      subtitle={`Lo que se dejó de cobrar por ofertas: ${fmtMoney(discounts.products)} en ${discounts.ordersWithDiscount} ${discounts.ordersWithDiscount === 1 ? 'pedido' : 'pedidos'} con descuento.`}>
      {discounts.topProducts.map((item, index, list) => <MeterRow key={item.name} last={index === list.length - 1}
        label={item.name} value={fmtMoney(item.discount)} detail={`${item.qty} u.`}
        ratio={item.discount / Math.max(list[0].discount, 1)}
        a11y={`${item.name}: ${fmtMoney(item.discount)} de descuento en ${item.qty} unidades`} />)}
    </ReportCard> : null}

    {!waiting && hasExpenses ? <ReportCard title="Gastos por categoría" subtitle="Las 5 con más gasto en el período.">
      {spent.byCategory.slice(0, 5).map((category, index, list) => <MeterRow key={category.categoryId || category.name}
        last={index === list.length - 1} label={category.name} value={fmtMoney(category.total)}
        detail={pct(category.total / spent.total)} ratio={category.total / categoryMax}
        a11y={`${category.name}: ${fmtMoney(category.total)}, ${pct(category.total / spent.total)} de los gastos`} />)}
    </ReportCard> : null}

    {waiting ? null : costs?.error ? <ReportCard title="Margen vs popularidad"><Unavailable /></ReportCard>
      : margins.coverage < MIN_COST_COVERAGE ? <View style={s.notice} accessible>
        <TriangleAlert size={18} color={CHIP.warning.fg} />
        <View style={{ flex: 1 }}>
          <Text style={s.noticeTitle}>Carga el costo de tus productos para ver el margen</Text>
          <Text style={s.noticeText}>{revenue > 0 ? `Hoy solo el ${pct(margins.coverage)} de lo vendido tiene costo. Se carga en la ficha de cada producto.` : 'Se carga en la ficha de cada producto.'}</Text>
        </View>
      </View>
        : <>
          <ReportCard title="Margen vs popularidad" subtitle="Qué empujar y qué ajustar en la carta.">
            <View style={s.grid}>
              {GROUPS.map(group => <View key={group.key} style={s.tile} accessible
                accessibilityLabel={`${group.label}: ${group.text}. ${groupNames(margins.groups[group.key])}`}>
                <Chip tone={group.tone} label={group.label} />
                <Text style={s.tileText}>{group.text}</Text>
                <Text style={s.tileNames} numberOfLines={3}>{groupNames(margins.groups[group.key])}</Text>
              </View>)}
            </View>
          </ReportCard>
          {margins.topProfit.length ? <ReportCard title="Más ganancia por producto">
            {margins.topProfit.map((product, index) => <View key={product.id}>
              {index > 0 ? <Divider /> : null}
              <View style={s.product} accessible accessibilityLabel={`${product.name}: ${product.units} vendidos, margen ${pct(product.margin)}, ganancia ${fmtMoney(product.profit)}`}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.productName} numberOfLines={1}>{product.name}</Text>
                  <Text style={s.productSub}>{product.units.toLocaleString('es-CL')} vendidos · margen {pct(product.margin)}</Text>
                </View>
                <Text style={s.productValue}>{fmtMoney(product.profit)}</Text>
              </View>
            </View>)}
          </ReportCard> : null}
          <View style={s.footnote}>
            <TriangleAlert size={14} color="#8E8E93" />
            <Text style={s.footnoteText}>
              {`Calculado con el ${pct(margins.coverage)} de las ventas.${margins.missing ? ` ${plural(margins.missing, 'producto no tiene', 'productos no tienen')} costo.` : ''}`}
            </Text>
          </View>
        </>}
  </>;
}

const s = StyleSheet.create({
  flow: { marginTop: 14 },
  flowGap: {},
  flowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 },
  flowLabel: { fontSize: 16, lineHeight: 21, color: '#000' },
  flowValue: { fontSize: 16, lineHeight: 21, color: '#3C3C43', fontVariant: ['tabular-nums'] },
  flowStrong: { fontWeight: '700', color: '#000' },
  track: { height: 5, borderRadius: 3, backgroundColor: '#EFEFEC', overflow: 'hidden', marginTop: 8 },
  fill: { height: '100%', borderRadius: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  tile: { flexBasis: '48%', flexGrow: 1, minHeight: 128, backgroundColor: '#F6F6F4', borderRadius: 16, padding: 12, gap: 6 },
  tileText: { fontSize: 13, lineHeight: 18, color: '#6E6E73' },
  tileNames: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: '#000' },
  product: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  productName: { fontSize: 16, lineHeight: 21, fontWeight: '500', color: '#000' },
  productSub: { fontSize: 14, lineHeight: 19, color: '#8E8E93', fontVariant: ['tabular-nums'] },
  productValue: { fontSize: 17, fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  notice: { flexDirection: 'row', gap: 10, backgroundColor: CHIP.warning.bg, borderRadius: 20, padding: 16, marginBottom: 10 },
  noticeTitle: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: '#000' },
  noticeText: { fontSize: 14, lineHeight: 19, color: '#6E6E73', marginTop: 2 },
  footnote: { flexDirection: 'row', gap: 8, paddingHorizontal: 6, paddingTop: 4 },
  footnoteText: { flex: 1, fontSize: 13, lineHeight: 18, color: '#8E8E93' },
});
