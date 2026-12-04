import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_RADIUS, BUTTON_PRIMARY } from '../lib/buttonTheme';
import ScreenHeader from './ScreenHeader';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Banknote, Check, CreditCard, ArrowLeftRight } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { fmtMoney } from '../lib/store';
import { getOrderPayment, recordOrderPayment } from '../lib/orderPayments';
import { MANUAL_PAYMENT_METHODS, manualPaymentPlan } from '../lib/manualPayment';
import { Bone } from './Skeleton';

const ICONS = { cash: Banknote, card: CreditCard, transfer: ArrowLeftRight };
export default function OrderPaymentSheet({ order, onClose, onSaved }) {
  const insets = useSafeAreaInsets();
  const [reviewed, setReviewed] = useState(null);
  const [method, setMethod] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    let mounted = true;
    getOrderPayment(order.id).then(fresh => {
      if (!mounted) return;
      manualPaymentPlan(fresh);
      setReviewed(fresh);
    }).catch(err => { if (mounted) setError(err.message || 'No se pudo consultar el pago.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [order.id, attempt]);
  const close = () => { if (!lock.current) onClose(); };
  const retry = () => { setLoading(true); setError(''); setAttempt(value => value + 1); };
  const save = async () => {
    if (lock.current || !reviewed || !method) return;
    lock.current = true; setSaving(true); setError('');
    try {
      const saved = await recordOrderPayment(reviewed, method);
      onSaved(saved);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onClose();
    } catch (err) { setError(err.message || 'No se pudo registrar el pago.'); }
    finally { lock.current = false; setSaving(false); }
  };
  const plan = reviewed ? manualPaymentPlan(reviewed) : null;
  const disabled = loading || saving || !plan || !method;
  return <Modal visible animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!saving} onRequestClose={close}>
    <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]} accessibilityViewIsModal>
      <ScreenHeader title="Registrar pago" onClose={close} closeDisabled={saving} style={{ marginHorizontal: -20 }} />
      <ScrollView contentContainerStyle={s.content}>
        {loading ? <View accessibilityLabel="Consultando saldo" accessibilityState={{ busy: true }}>
          <View style={s.amountCard}><Text style={s.subtitle}>Saldo pendiente</Text><Bone width={144} height={32} style={{ marginVertical: 4 }} /></View>
          <Text style={s.label}>Forma de pago</Text>
          {MANUAL_PAYMENT_METHODS.map(option => <View key={option.id} style={s.option}><Bone width={16} height={16} radius={4} /><Bone width={112} height={12} /></View>)}
        </View> : plan ? <>
          <View style={s.amountCard}><Text style={s.subtitle}>Saldo pendiente</Text><Text style={s.amount}>{fmtMoney(plan.amount)}</Text>
            {plan.paid > 0 && <Text style={s.subtitle}>Ya pagado: {fmtMoney(plan.paid)}</Text>}</View>
          <Text style={s.label}>Forma de pago</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel="Forma de pago">
            {MANUAL_PAYMENT_METHODS.map(option => {
              const Icon = ICONS[option.id]; const selected = option.id === method;
              return <Pressable key={option.id} onPress={() => setMethod(option.id)} disabled={saving}
                accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: selected, disabled: saving }}
                style={({ pressed }) => [s.option, selected && s.selected, pressed && s.pressed]}>
                <Icon size={22} color={selected ? '#000' : '#111'} /><Text style={s.optionText}>{option.label}</Text>
                <View style={[s.radio, selected && s.radioSelected]}>{selected && <Check size={14} color="#fff" strokeWidth={3} />}</View>
              </Pressable>;
            })}
          </View>
          <Text style={s.note}>Confirma solo un pago que ya recibiste. Este registro no realiza cargos a tarjetas ni transferencias.</Text>
        </> : <Pressable onPress={retry} style={s.retry} accessibilityRole="button"><Text style={s.retryText}>Volver a consultar</Text></Pressable>}
        {!!error && <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text>}
      </ScrollView>
      <Pressable onPress={save} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled, busy: saving }}
        style={({ pressed }) => [s.save, disabled && s.disabled, pressed && s.pressed]}>
        {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveText}>{plan ? `Registrar pago · ${fmtMoney(plan.amount)}` : 'Registrar pago'}</Text>}
      </Pressable>
    </View>
  </Modal>;
}
const s = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: SCREEN_BACKGROUND, padding: 20, paddingTop: 0 },
  heading: { flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 24 }, copy: { flex: 1 },
  title: { fontSize: 23, lineHeight: 29, fontWeight: '700', color: '#111', letterSpacing: -0.5 },
  subtitle: { color: '#6E6E73', fontSize: 14, lineHeight: 21, marginTop: 4 },
  close: { borderRadius: BUTTON_RADIUS,  width: 44, height: 44,  backgroundColor: '#E5E5EA', alignItems: 'center', justifyContent: 'center' },
  content: { paddingTop: 12, paddingBottom: 24 }, amountCard: { padding: 20, borderRadius: 18, backgroundColor: '#fff', marginBottom: 28 },
  amount: { fontSize: 36, lineHeight: 44, fontWeight: '700', color: '#111', letterSpacing: -1, marginVertical: 4 },
  label: { fontSize: 16, fontWeight: '600', color: '#111', marginBottom: 12 },
  option: { borderRadius: BUTTON_RADIUS,  minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16,  backgroundColor: '#fff', borderWidth: 1.5, borderColor: 'transparent', marginBottom: 8 },
  selected: { borderColor: '#000', backgroundColor: '#F2F2F2' }, optionText: { flex: 1, color: '#111', fontSize: 16, fontWeight: '500' },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: '#C7C7CC', alignItems: 'center', justifyContent: 'center' },
  radioSelected: { backgroundColor: BUTTON_PRIMARY, borderColor: '#000' },
  note: { fontSize: 13, lineHeight: 20, color: '#6E6E73', marginTop: 16 }, error: { color: '#B42318', fontSize: 14, lineHeight: 21, marginTop: 16 },
  retry: { borderRadius: BUTTON_RADIUS,  padding: 16, alignSelf: 'flex-start' }, retryText: { color: '#000', fontWeight: '600' },
  save: { borderRadius: BUTTON_RADIUS,  minHeight: 52, padding: 14,  backgroundColor: BUTTON_PRIMARY, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  saveText: { color: '#fff', fontSize: 16, lineHeight: 22, fontWeight: '600' }, disabled: { opacity: 0.4 }, pressed: { opacity: 0.65 },
});
