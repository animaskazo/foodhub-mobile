import React, { useEffect, useMemo, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Camera, Funnel, Plus, ReceiptText, Repeat, X } from 'lucide-react-native';
import ScreenHeader from '../components/ScreenHeader';
import OrderFilterSheet from '../components/OrderFilterSheet';
import { Bone } from '../components/Skeleton';
import { FLOATING_POS_CLEARANCE, TAB_BAR_CLEARANCE } from '../components/TabBar';
import { Empty, Hero, Kpi, KpiRow, fmtCompact, plural, signedPct } from '../components/reports/ReportUI';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import { fmtMoney } from '../lib/store';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { EXPENSE_KINDS, groupByMonth, monthSummary } from '../lib/expenseData';
import { captureReceipt, consumeExpensesChanged, getExpenses, peekExpenses, stageReceipt } from '../lib/expenses';

const KIND_FILTERS = EXPENSE_KINDS.map(kind => ({ id: kind.key, label: kind.label }));
const DAY = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' });
const dayLabel = iso => DAY.format(new Date(`${iso}T12:00:00`)).replace(/\./g, '');
const EMPTY = { all: 'Aún no registras gastos. Fotografía una boleta o agrega uno a mano.', fixed: 'Sin gastos fijos. Marca un gasto como fijo para que se repita cada mes.', variable: 'Sin gastos variables en los últimos 12 meses.' };

// Abre el editor: con foto (escanear/galería) o vacío (a mano).
async function startExpense(source) {
  if (source === 'manual') { router.push('/gasto'); return; }
  try {
    const asset = await captureReceipt(source);
    if (!asset) return;
    stageReceipt(asset);
    router.push({ pathname: '/gasto', params: { scan: '1' } });
  } catch (error) {
    Alert.alert('No se pudo abrir la foto', error?.message || 'Inténtalo de nuevo.');
  }
}

function chooseSource() {
  const options = ['Fotografiar boleta o factura', 'Elegir de la galería', 'Ingresar a mano', 'Cancelar'];
  const sources = ['camera', 'library', 'manual'];
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions({ options, cancelButtonIndex: 3, title: 'Nuevo gasto' }, index => { if (sources[index]) startExpense(sources[index]); });
    return;
  }
  Alert.alert('Nuevo gasto', undefined, [
    { text: options[0], onPress: () => startExpense('camera') },
    { text: options[1], onPress: () => startExpense('library') },
    { text: options[2], onPress: () => startExpense('manual') },
    { text: 'Cancelar', style: 'cancel' },
  ]);
}

function ExpenseRow({ row, last }) {
  const category = row.expense_categories;
  const title = row.description || row.supplier || category?.name || 'Gasto';
  const detail = [category?.name, row.description && row.supplier ? row.supplier : null, dayLabel(row.expense_date)].filter(Boolean).join(' · ');
  return <Pressable onPress={() => router.push({ pathname: '/gasto', params: { id: row.occurrenceOf || row.id } })}
    accessibilityRole="button" accessibilityHint="Abre el gasto para editarlo"
    accessibilityLabel={`${title}, ${fmtMoney(row.amount)}, ${detail}${row.is_recurring ? ', gasto fijo mensual' : ''}${row.receipt_url ? ', con boleta' : ''}`}
    style={({ pressed }) => [s.row, !last && s.rowDivider, pressed && s.pressed]}>
    <View style={[s.dot, { backgroundColor: `${category?.color || '#8E8E93'}22` }]}>
      {row.is_recurring ? <Repeat size={17} color={category?.color || '#6E6E73'} strokeWidth={2.2} />
        : <ReceiptText size={17} color={category?.color || '#6E6E73'} strokeWidth={2} />}
    </View>
    <View style={s.rowText}>
      <Text style={s.rowTitle} numberOfLines={1}>{title}</Text>
      <Text style={s.rowDetail} numberOfLines={1}>{detail}</Text>
    </View>
    <View style={s.rowEnd}>
      <Text style={s.amount} numberOfLines={1}>{fmtMoney(row.amount)}</Text>
      {row.is_recurring ? <Text style={s.fixedTag}>Fijo</Text> : row.receipt_url ? <Text style={s.receiptTag}>Boleta</Text> : null}
    </View>
  </Pressable>;
}

function MonthSkeleton() {
  return <View style={s.group}>{[0, 1, 2, 3].map(index => <View key={index} style={[s.row, index < 3 && s.rowDivider]}>
    <Bone width={36} height={36} radius={18} />
    <View style={{ flex: 1, gap: 6 }}><Bone width="55%" height={15} /><Bone width="38%" height={12} /></View>
    <Bone width={64} height={15} />
  </View>)}</View>;
}

export default function ExpensesScreen({ active }) {
  const [data, setData] = useState(() => peekExpenses());
  const [loading, setLoading] = useState(() => !peekExpenses());
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [kind, setKind] = useState('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const kindLabel = EXPENSE_KINDS.find(item => item.key === kind)?.label || 'Todos';

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    // Al volver de guardar o eliminar, pide datos frescos sin pasar por el caché.
    getExpenses({ forceRefresh: consumeExpensesChanged() })
      .then(next => { if (live) { setData(next); setError(''); } },
        err => { if (live) setError(err?.message || 'No se pudieron cargar los gastos.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [active]);

  const refresh = () => {
    setRefreshing(true);
    getExpenses({ forceRefresh: true })
      .then(next => { setData(next); setError(''); }, err => setError(err?.message || 'No se pudieron cargar los gastos.'))
      .finally(() => setRefreshing(false));
  };

  const months = useMemo(() => groupByMonth(data?.expanded, kind), [data, kind]);
  const summary = useMemo(() => monthSummary(data?.expanded), [data]);
  const busy = loading && !data;
  const delta = summary.change == null ? null : {
    // En gastos, subir es malo: rojo si aumentan, verde si bajan.
    tone: Math.abs(summary.change) < 0.005 ? 'flat' : summary.change > 0 ? 'down' : 'up',
    text: `${signedPct(summary.change)} vs mes anterior`,
  };

  return <View style={s.container}>
    <ScreenHeader title="Gastos" leading={
      <Pressable onPress={() => setFilterOpen(true)} hitSlop={8} accessibilityRole="button"
        accessibilityLabel={`Filtrar gastos: ${kindLabel}`} accessibilityState={{ expanded: filterOpen }}
        style={({ pressed }) => [s.headerButton, pressed && { opacity: 0.5 }]}>
        <Funnel size={20} color={kind === 'all' ? '#737373' : '#000'} fill={kind === 'all' ? 'none' : '#000'} />
      </Pressable>
    } action={
      <Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); chooseSource(); }} hitSlop={8}
        accessibilityRole="button" accessibilityLabel="Agregar gasto" style={({ pressed }) => [s.headerButton, pressed && { opacity: 0.5 }]}>
        <Plus size={24} color="#111" strokeWidth={2} />
      </Pressable>
    } />
    <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      {error ? <Text style={s.error}>{error}</Text> : null}

      {/* Acción principal: fotografiar la boleta; la IA completa monto, fecha y categoría. */}
      <Pressable onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); startExpense('camera'); }}
        accessibilityRole="button" accessibilityLabel="Escanear boleta o factura" accessibilityHint="Abre la cámara y completa el gasto con los datos de la boleta"
        style={({ pressed }) => [s.scan, pressed && { opacity: 0.8 }]}>
        <Camera size={22} color="#fff" strokeWidth={2} />
        <Text style={s.scanText}>Escanear boleta o factura</Text>
      </Pressable>
      <View style={s.scanLinks}>
        <Pressable onPress={() => startExpense('library')} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [s.link, pressed && { opacity: 0.5 }]}>
          <Text style={s.linkText}>Elegir de la galería</Text>
        </Pressable>
        <Text style={s.linkDot}>·</Text>
        <Pressable onPress={() => startExpense('manual')} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [s.link, pressed && { opacity: 0.5 }]}>
          <Text style={s.linkText}>Ingresar a mano</Text>
        </Pressable>
      </View>

      <Hero loading={busy} label={`Gastado en ${summary.label}`} value={fmtMoney(summary.total)} delta={delta}
        note={summary.count ? 'Sin gastos el mes anterior para comparar.' : 'Sin gastos este mes.'} />
      <KpiRow>
        <Kpi loading={busy} value={fmtCompact(summary.fixed)} label="Fijos" detail="se repiten cada mes" />
        <Kpi loading={busy} value={fmtCompact(summary.variable)} label="Variables" detail="compras puntuales" />
        <Kpi loading={busy} value={summary.count.toLocaleString('es-CL')} label="Gastos" detail="este mes" />
      </KpiRow>

      {kind !== 'all' ? <Pressable onPress={() => setKind('all')} accessibilityRole="button" accessibilityLabel={`Quitar filtro ${kindLabel}`}
        style={({ pressed }) => [s.activeFilter, pressed && { opacity: 0.6 }]}>
        <Text style={s.activeFilterText}>Solo {kindLabel.toLowerCase()}</Text>
        <X size={15} color="#fff" strokeWidth={2.4} />
      </Pressable> : null}
      {busy ? <><View style={s.monthHead}><Bone width={120} height={17} /></View><MonthSkeleton /></>
        : months.length ? months.map(month => <View key={month.key} style={s.month}>
          <View style={s.monthHead} accessible accessibilityRole="header" accessibilityLabel={`${month.label}: ${fmtMoney(month.total)}, ${plural(month.count, 'gasto', 'gastos')}`}>
            <Text style={s.monthTitle}>{month.label}</Text>
            <Text style={s.monthTotal}>{fmtMoney(month.total)}</Text>
          </View>
          {kind === 'all' && month.fixed > 0 && month.variable > 0 ? <Text style={s.monthSplit}>
            Fijos {fmtMoney(month.fixed)} · Variables {fmtMoney(month.variable)}
          </Text> : null}
          <View style={s.group}>
            {month.items.map((row, index) => <ExpenseRow key={`${row.id}:${row.expense_date}`} row={row} last={index === month.items.length - 1} />)}
          </View>
        </View>)
          : <View style={[s.group, s.pad]}><Empty text={error ? 'Los gastos no están disponibles por ahora.' : EMPTY[kind]} /></View>}
    </ScrollView>
    {filterOpen && <OrderFilterSheet title="Tipo de gasto" options={KIND_FILTERS} value={kind} onChange={setKind} onClose={() => setFilterOpen(false)} />}
  </View>;
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  headerButton: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  activeFilter: { alignSelf: 'flex-start', minHeight: 36, borderRadius: 18, backgroundColor: '#000', flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 14, paddingRight: 12, marginTop: 20 },
  activeFilterText: { fontSize: 14, fontWeight: '600', color: '#fff' },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: TAB_BAR_CLEARANCE + FLOATING_POS_CLEARANCE + 16 },
  error: { color: '#C4161C', fontSize: 14, lineHeight: 19, marginBottom: 10 },
  scan: { minHeight: 56, borderRadius: BUTTON_RADIUS, backgroundColor: '#000', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20,
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 6 } },
  scanText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  scanLinks: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 6, marginBottom: 12 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  linkText: { fontSize: 15, fontWeight: '600', color: '#3A3A3C' },
  linkDot: { fontSize: 15, color: '#AEAEB2' },
  month: { marginTop: 8 },
  monthHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, paddingHorizontal: 4, marginTop: 20, marginBottom: 8 },
  monthTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700', letterSpacing: -0.4, color: '#000' },
  monthTotal: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: '#000', fontVariant: ['tabular-nums'] },
  monthSplit: { fontSize: 13, lineHeight: 18, color: '#6E6E73', paddingHorizontal: 4, marginTop: -4, marginBottom: 8, fontVariant: ['tabular-nums'] },
  group: { backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden' },
  pad: { paddingHorizontal: 18, paddingVertical: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingHorizontal: 16, paddingVertical: 12 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  pressed: { backgroundColor: '#F6F6F4' },
  dot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '500', color: '#000' },
  rowDetail: { fontSize: 13, lineHeight: 18, color: '#8E8E93', marginTop: 2 },
  rowEnd: { alignItems: 'flex-end', gap: 3 },
  amount: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: '#000', fontVariant: ['tabular-nums'] },
  fixedTag: { fontSize: 11, lineHeight: 14, fontWeight: '600', color: '#6E6E73' },
  receiptTag: { fontSize: 11, lineHeight: 14, fontWeight: '600', color: '#8E8E93' },
});
