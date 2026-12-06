import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { CircleCheck, Lock, LockOpen, TriangleAlert } from 'lucide-react-native';
import ScreenHeader from './ScreenHeader';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_PRIMARY, BUTTON_RADIUS } from '../lib/buttonTheme';
import { fmtMoney } from '../lib/store';
import { canManageShifts } from '../lib/roles';
import { closeShift, getShiftSales, openShift } from '../lib/shifts';

const digits = text => text.replace(/\D/g, '').slice(0, 9);
const clock = iso => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

function Row({ label, value, strong, last }) {
  return <View style={[styles.row, !last && styles.divider]} accessible accessibilityLabel={`${label}: ${value}`}>
    <Text style={[styles.rowLabel, strong && styles.strong]} numberOfLines={1}>{label}</Text>
    <Text style={[styles.rowValue, strong && styles.strong]}>{value}</Text>
  </View>;
}

function MoneyRow({ label, value, onChange, editable, autoFocus, last }) {
  return <View style={[styles.row, !last && styles.divider]}>
    <Text style={styles.moneyLabel} numberOfLines={1}>{label}</Text>
    <Text style={styles.currency}>$</Text>
    <TextInput value={value ? Number(value).toLocaleString('es-CL') : ''} onChangeText={text => onChange(digits(text))} placeholder="0" placeholderTextColor="#A1A1A6"
      keyboardType="number-pad" returnKeyType="done" editable={editable} autoFocus={autoFocus}
      style={styles.input} accessibilityLabel={label} />
  </View>;
}

function differenceOf(difference) {
  if (difference === 0) return { label: 'Cuadra exacto', color: '#1B7F3B', Icon: CircleCheck };
  if (difference < 0) return { label: `Faltan ${fmtMoney(-difference)}`, color: '#C62828', Icon: TriangleAlert };
  return { label: `Sobran ${fmtMoney(difference)}`, color: '#A15C00', Icon: TriangleAlert };
}

/**
 * Abrir y cerrar caja, como en el POS web. `register` viene de useCashRegister.
 * Se usa dentro del perfil (con volver) y como sheet desde el punto de venta (con cerrar).
 */
export default function CashRegister({ register, staff, userId, organizationId, onBack, onClose, onChanged }) {
  const { shift, loading, requireStarting, requireEnding } = register;
  const allowed = canManageShifts(staff);
  const [amount, setAmount] = useState('');
  const [sales, setSales] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [closedSummary, setClosedSummary] = useState(null);

  useEffect(() => {
    setAmount('');
    setError('');
    setSales(null);
    if (!shift) return;
    let current = true;
    getShiftSales(shift).then(result => { if (current) setSales(result); })
      .catch(() => { if (current) setError('No se pudieron cargar las ventas del turno.'); });
    return () => { current = false; };
  }, [shift?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = err => {
    setError(err.message || 'No se pudo completar.');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  };

  const open = async () => {
    Keyboard.dismiss();
    setBusy(true); setError('');
    try {
      const opened = await openShift({ organizationId, startingBalance: Number(amount) || 0, userId });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setClosedSummary(null);
      register.setShift({ ...opened, opened_by_name: staff?.full_name || null });
      onChanged?.(opened);
    } catch (err) { fail(err); } finally { setBusy(false); }
  };

  const counted = amount === '' ? null : Number(amount);
  const close = async () => {
    Keyboard.dismiss();
    setBusy(true); setError('');
    try {
      // Recalcula al momento de cerrar: pudo haber cobros mientras la pantalla estaba abierta.
      const fresh = await getShiftSales(shift);
      await closeShift({ shiftId: shift.id, countedCash: counted, expectedCash: fresh.expectedCash, totalSales: fresh.total, userId });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setClosedSummary({ total: fresh.total, difference: counted == null ? null : counted - fresh.expectedCash });
      register.setShift(null);
      onChanged?.(null);
    } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const confirmClose = () => Alert.alert('¿Cerrar la caja?', 'Se guardará el arqueo y no se podrá volver a abrir este turno.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Cerrar caja', style: 'destructive', onPress: close },
  ]);

  const title = shift ? 'Cerrar caja' : 'Abrir caja';
  const missing = shift ? requireEnding && amount === '' : requireStarting && amount === '';
  const difference = shift && sales && counted != null ? differenceOf(counted - sales.expectedCash) : null;

  return <View style={styles.container}>
    <ScreenHeader variant="sheet" title={loading ? 'Caja' : title} onBack={onBack} onClose={onClose} closeDisabled={busy} backDisabled={busy} />
    {loading ? <View style={styles.center}><ActivityIndicator color="#8E8E93" /></View> : <>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={[styles.badge, shift && styles.badgeOpen]}>
            {shift ? <LockOpen size={26} color="#1B7F3B" /> : <Lock size={26} color="#6E6E73" />}
          </View>
          <Text style={styles.heroTitle} accessibilityRole="header">{shift ? 'Caja abierta' : 'Caja cerrada'}</Text>
          <Text style={styles.heroDetail}>
            {shift ? `Desde las ${clock(shift.start_time)}${shift.opened_by_name ? ` · ${shift.opened_by_name}` : ''}`
              : closedSummary ? `Turno cerrado. Ventas: ${fmtMoney(closedSummary.total)}${closedSummary.difference == null ? '' : ` · ${differenceOf(closedSummary.difference).label}`}`
              : allowed ? 'Ábrela para empezar a vender.' : 'Un vendedor o encargado debe abrirla.'}
          </Text>
        </View>

        {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}

        {!shift && allowed && <>
          <View style={styles.group}>
            <MoneyRow label="Fondo inicial" value={amount} onChange={setAmount} editable={!busy} autoFocus last />
          </View>
          <Text style={styles.footer}>{requireStarting ? 'Efectivo con que parte la caja. Es obligatorio.' : 'Efectivo con que parte la caja (opcional).'}</Text>
        </>}

        {shift && <>
          <Text style={styles.section} accessibilityRole="header">Ventas del turno</Text>
          {!sales ? <View style={[styles.group, styles.loadingGroup]}><ActivityIndicator color="#8E8E93" /></View> : <View style={styles.group}>
            <Row label="Efectivo" value={fmtMoney(sales.cash)} />
            <Row label="Tarjeta" value={fmtMoney(sales.card)} />
            <Row label="Transferencia" value={fmtMoney(sales.transfer)} />
            {sales.online > 0 && <Row label="Online" value={fmtMoney(sales.online)} />}
            {sales.other > 0 && <Row label="Otros" value={fmtMoney(sales.other)} />}
            <Row label={`Total · ${sales.orderCount} ${sales.orderCount === 1 ? 'pedido' : 'pedidos'}`} value={fmtMoney(sales.total)} strong last />
          </View>}

          {allowed && sales && <>
            <Text style={styles.section} accessibilityRole="header">Arqueo</Text>
            <View style={styles.group}>
              <Row label="Fondo inicial" value={fmtMoney(sales.starting)} />
              <Row label="Ventas en efectivo" value={`+ ${fmtMoney(sales.cash)}`} />
              <Row label="Efectivo esperado" value={fmtMoney(sales.expectedCash)} strong />
              <MoneyRow label="Efectivo contado" value={amount} onChange={setAmount} editable={!busy} last />
            </View>
            {difference ? <View style={styles.differenceLine} accessibilityLiveRegion="polite">
              <difference.Icon size={15} color={difference.color} />
              <Text style={[styles.differenceText, { color: difference.color }]}>{difference.label}</Text>
            </View> : <Text style={styles.footer}>{requireEnding ? 'Cuenta el efectivo de la caja. Es obligatorio para cerrar.' : 'Cuenta el efectivo de la caja (opcional).'}</Text>}
          </>}
        </>}

        {!allowed && <Text style={styles.footer}>Tu rol puede vender, pero abrir y cerrar la caja le corresponde a un vendedor o encargado.</Text>}
      </ScrollView>

      {allowed && <View style={styles.actions}>
        <Pressable onPress={shift ? confirmClose : open} disabled={busy || missing || (shift && !sales)}
          accessibilityRole="button" accessibilityState={{ disabled: busy || missing, busy }}
          style={({ pressed }) => [styles.primary, shift && styles.destructive, (busy || missing || (shift && !sales)) && styles.disabled, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{title}</Text>}
        </Pressable>
      </View>}
    </>}
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  hero: { alignItems: 'center', paddingTop: 28, paddingBottom: 20, gap: 6 },
  badge: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#E9E9E6', alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  badgeOpen: { backgroundColor: '#E3F3E7' },
  heroTitle: { fontSize: 22, lineHeight: 28, fontWeight: '600', color: '#111', letterSpacing: -0.4 },
  heroDetail: { fontSize: 15, lineHeight: 20, color: '#6E6E73', textAlign: 'center', paddingHorizontal: 16 },
  section: { color: '#6E6E73', fontSize: 13, fontWeight: '600', letterSpacing: 0.2, textTransform: 'uppercase', marginTop: 24, marginBottom: 8, marginHorizontal: 16 },
  group: { backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' },
  loadingGroup: { minHeight: 120, alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  rowLabel: { flex: 1, fontSize: 17, color: '#111', letterSpacing: -0.3 },
  rowValue: { fontSize: 17, color: '#6E6E73', fontVariant: ['tabular-nums'] },
  strong: { color: '#111', fontWeight: '600' },
  moneyLabel: { flexShrink: 0, fontSize: 17, color: '#111', letterSpacing: -0.3 },
  currency: { fontSize: 17, color: '#6E6E73' },
  input: { flex: 1, minWidth: 80, minHeight: 52, fontSize: 17, color: '#111', textAlign: 'right', padding: 0, fontVariant: ['tabular-nums'] },
  footer: { color: '#6E6E73', fontSize: 13, lineHeight: 18, marginTop: 8, marginHorizontal: 16 },
  differenceLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, marginHorizontal: 16 },
  differenceText: { fontSize: 15, fontWeight: '600' },
  error: { color: '#C62828', fontSize: 14, lineHeight: 19, marginBottom: 8, marginHorizontal: 16, textAlign: 'center' },
  actions: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 },
  primary: { minHeight: 56, borderRadius: BUTTON_RADIUS, backgroundColor: BUTTON_PRIMARY, alignItems: 'center', justifyContent: 'center' },
  destructive: { backgroundColor: '#B3261E' },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
});
