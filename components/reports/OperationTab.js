import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { ACCENT_BLUE } from '../../lib/colors';
import { fmtMoney } from '../../lib/store';
import { classifyOrderChannel } from '../../lib/orderChannel';
import { cancellations, cashStatus, deliveryTime, kitchenTime, lowStockItems, salesByHour, shiftRows } from '../../lib/reportData';
import { Bone } from '../Skeleton';
import { Chip, Divider, Empty, KV, Kpi, KpiRow, ReportCard, SectionTitle, Unavailable, VBars, pct, plural } from './ReportUI';

const TIME = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DAY_FMT = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });
const shortDay = date => {
  const text = DAY_FMT.format(date).replace(/,/g, '').replace(/\./g, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const signedMoney = value => `${value > 0 ? '+' : value < 0 ? '−' : ''}${fmtMoney(Math.abs(value))}`;
const minutes = value => `${Math.round(value)} min`;
const UNIT = { unit: 'u.', units: 'u.', unidad: 'u.', un: 'u.' };
const stockText = (value, unit) => `${Number(value).toLocaleString('es-CL', { maximumFractionDigits: 2 })} ${UNIT[unit] || unit}`;

// Estado del turno: En curso, Cuadrada, Faltante −$X, Sobrante +$X o Sin cuadre.
function shiftChip(row) {
  if (row.open) return { tone: 'info', label: 'En curso' };
  const status = cashStatus(row.diff);
  const tone = { ok: 'ok', short: 'danger', over: 'warning', neutral: 'neutral' }[status.tone];
  const amount = row.diff != null && Math.round(row.diff) !== 0 ? ` ${signedMoney(row.diff)}` : '';
  return { tone, label: `${status.label}${amount}` };
}

function ShiftRow({ row, last, expanded, onToggle }) {
  const start = new Date(row.start);
  const hours = `${TIME.format(start)}–${row.end ? TIME.format(new Date(row.end)) : 'ahora'}`;
  const chip = shiftChip(row);
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return <View style={[s.shift, !last && s.shiftDivider]}>
    <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded }}
      accessibilityLabel={`Turno del ${shortDay(start)}, ${hours}, ${plural(row.orderCount, 'pedido', 'pedidos')}. Ventas ${fmtMoney(row.total)}. ${chip.label}`}
      accessibilityHint={expanded ? 'Oculta el arqueo' : 'Muestra el arqueo de caja'}
      style={({ pressed }) => [s.shiftHead, pressed && s.pressed]}>
      <View style={s.shiftText}>
        <Text style={s.shiftDate}>{shortDay(start)}</Text>
        <Text style={s.shiftHours} numberOfLines={2}>{hours} · {plural(row.orderCount, 'pedido', 'pedidos')}</Text>
      </View>
      <View style={s.shiftRight}>
        <Text style={s.shiftTotal}>{fmtMoney(row.total)}</Text>
        <Chip tone={chip.tone} label={chip.label} style={{ alignSelf: 'flex-end' }} />
      </View>
      <Chevron size={18} color="#C4C4C7" strokeWidth={2.2} />
    </Pressable>
    {expanded && <View style={s.shiftDetail}>
      <KV label="Fondo inicial" value={fmtMoney(row.starting)} />
      <KV label="Efectivo cobrado" value={fmtMoney(row.methods.cash)} />
      <KV label="Efectivo esperado" value={fmtMoney(row.expectedCash)} strong />
      <KV label="Efectivo declarado" value={row.declared == null ? '—' : fmtMoney(row.declared)} />
      {!row.open && row.diff != null ? <KV label="Diferencia" value={signedMoney(row.diff)} strong
        tone={Math.round(row.diff) < 0 ? 'bad' : Math.round(row.diff) > 0 ? 'warning' : undefined} /> : null}
      {row.methods.card + row.methods.transfer + row.methods.online + row.methods.other > 0 ? <View style={s.otherMethods}>
        <Text style={s.otherTitle}>Otros medios</Text>
        {row.methods.card > 0 ? <KV label="Tarjeta" value={fmtMoney(row.methods.card)} /> : null}
        {row.methods.transfer > 0 ? <KV label="Transferencia" value={fmtMoney(row.methods.transfer)} /> : null}
        {row.methods.online > 0 ? <KV label="Pago en línea" value={fmtMoney(row.methods.online)} /> : null}
        {row.methods.other > 0 ? <KV label="Otros" value={fmtMoney(row.methods.other)} /> : null}
      </View> : null}
    </View>}
  </View>;
}

export default function OperationTab({ loading, current, previous, orders, shifts, shiftsError, extras, extrasLoading }) {
  const [openShift, setOpenShift] = useState(null);
  const report = useMemo(() => ({
    kitchen: kitchenTime(current),
    kitchenBefore: kitchenTime(previous),
    delivery: deliveryTime(current, classifyOrderChannel),
    cancelled: cancellations(current),
    hours: salesByHour(current),
    shifts: shiftRows(shifts, orders),
  }), [current, previous, orders, shifts]);
  const { kitchen, kitchenBefore, delivery, cancelled, hours, shifts: rows } = report;
  const inventory = extras?.inventory;
  const lowStock = useMemo(() => lowStockItems(inventory?.data), [inventory]);
  const kitchenDiff = kitchen && kitchenBefore ? Math.round(kitchen.minutes - kitchenBefore.minutes) : null;
  const peak = hours.peak;

  return <>
    <KpiRow>
      <Kpi loading={loading} value={kitchen ? minutes(kitchen.minutes) : '—'} label="En cocina"
        detail={kitchen ? (kitchenDiff ? `${kitchenDiff > 0 ? '+' : '−'}${Math.abs(kitchenDiff)} min` : kitchenDiff === 0 ? 'Igual que antes' : null) : 'Sin tiempos'}
        detailTone={kitchenDiff < 0 ? 'good' : kitchenDiff > 0 ? 'bad' : undefined} />
      <Kpi loading={loading} value={delivery ? minutes(delivery.minutes) : '—'} label="Delivery"
        detail={delivery ? 'de listo a entregado' : 'Sin entregas registradas'} />
      <Kpi loading={loading} value={cancelled.count ? `${cancelled.count} · ${pct(cancelled.rate)}` : '0'} label="Cancelados"
        valueTone={cancelled.rate >= 0.05 && cancelled.count > 0 ? 'warning' : undefined}
        detail={cancelled.count ? plural(cancelled.reasons.length, 'motivo', 'motivos') : 'Ninguno'} />
    </KpiRow>

    <ReportCard loading={loading} title="Hora pico"
      accessory={peak ? <Text style={s.peak}>{`${String(peak.hour).padStart(2, '0')}:00`}</Text> : null}
      subtitle={peak ? `${plural(peak.count, 'pedido', 'pedidos')} entre ${peak.hour}:00 y ${peak.hour + 1}:00. Útil para armar los turnos.` : 'Aún no hay pedidos en este período.'}>
      {loading || hours.hours.length ? <VBars loading={loading} height={112} highlight={peak?.hour}
        items={hours.hours.map(slot => ({ key: slot.hour, value: slot.count, label: String(slot.hour), a11y: `${slot.hour}:00, ${plural(slot.count, 'pedido', 'pedidos')}` }))} /> : null}
    </ReportCard>

    <SectionTitle>Turnos de caja</SectionTitle>
    <View style={s.group}>
      {loading ? <View style={s.shift}><View style={s.shiftHead}><View style={{ flex: 1, gap: 6 }}><Bone width="40%" height={16} /><Bone width="60%" height={13} /></View><Bone width={80} height={16} /></View></View>
        : shiftsError ? <View style={s.groupPad}><Unavailable /></View>
          : rows.length ? rows.map((row, index) => <ShiftRow key={row.id} row={row} last={index === rows.length - 1}
            expanded={openShift === row.id}
            onToggle={() => {
              Haptics.selectionAsync().catch(() => {});
              setOpenShift(openShift === row.id ? null : row.id);
            }} />)
            : <View style={s.groupPad}><Empty text="No hay turnos en este período. Aparecen al abrir caja desde el punto de venta." /></View>}
    </View>

    <ReportCard loading={loading} title="Cancelaciones" subtitle="Motivo registrado al cancelar." style={{ marginTop: 10 }}>
      {cancelled.count ? cancelled.reasons.map((item, index) => <View key={item.reason}>
        {index > 0 ? <Divider /> : null}
        <View style={s.reason} accessible accessibilityLabel={`${item.reason}: ${plural(item.count, 'pedido', 'pedidos')}`}>
          <Text style={s.reasonText} numberOfLines={2}>{item.reason}</Text>
          <Text style={s.reasonCount}>{item.count}</Text>
        </View>
      </View>) : !loading ? <Empty text="No hubo pedidos cancelados en este período." /> : null}
    </ReportCard>

    {inventory?.error || extras?.error ? <ReportCard title="Stock bajo"><Unavailable /></ReportCard>
      : extrasLoading ? null
        : lowStock.length ? <ReportCard title="Stock bajo">
          {lowStock.map((item, index) => <View key={item.id}>
            {index > 0 ? <Divider /> : null}
            <View style={s.stock} accessible accessibilityLabel={`${item.name}: quedan ${stockText(item.stock, item.unit)}, mínimo ${stockText(item.threshold, item.unit)}`}>
              <View style={s.stockText}>
                <Text style={s.stockName} numberOfLines={1}>{item.name}</Text>
                <Text style={s.stockSub}>{item.stock <= 0 ? 'Sin stock' : `Bajo el mínimo de ${stockText(item.threshold, item.unit)}`}</Text>
              </View>
              <Chip tone={item.tone} label={stockText(item.stock, item.unit)} />
            </View>
          </View>)}
        </ReportCard> : null}
  </>;
}

const s = StyleSheet.create({
  peak: { fontSize: 19, fontWeight: '700', color: ACCENT_BLUE, fontVariant: ['tabular-nums'] },
  group: { backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden' },
  groupPad: { paddingHorizontal: 18, paddingBottom: 14 },
  shift: { paddingHorizontal: 18 },
  shiftDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  shiftHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 68, paddingVertical: 12 },
  pressed: { opacity: 0.6 },
  shiftText: { flex: 1, minWidth: 0 },
  shiftDate: { fontSize: 17, lineHeight: 22, fontWeight: '500', color: '#000' },
  shiftHours: { fontSize: 14, lineHeight: 19, color: '#8E8E93', marginTop: 2, fontVariant: ['tabular-nums'] },
  shiftRight: { alignItems: 'flex-end', gap: 5 },
  shiftTotal: { fontSize: 17, fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  shiftDetail: { paddingBottom: 14 },
  otherMethods: { marginTop: 8, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2E2DE' },
  otherTitle: { fontSize: 13, fontWeight: '600', color: '#8E8E93', marginBottom: 2 },
  reason: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 12 },
  reasonText: { flex: 1, fontSize: 16, color: '#000' },
  reasonCount: { fontSize: 16, fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  stock: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  stockText: { flex: 1, minWidth: 0 },
  stockName: { fontSize: 16, lineHeight: 21, fontWeight: '500', color: '#000' },
  stockSub: { fontSize: 14, lineHeight: 19, color: '#8E8E93' },
});
