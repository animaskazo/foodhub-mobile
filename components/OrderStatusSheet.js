import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_RADIUS, BUTTON_PRIMARY } from '../lib/buttonTheme';
import ScreenHeader from './ScreenHeader';
import React, { useRef, useState } from 'react';
import { View, Text, Pressable, Modal, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import { STATUS_LABELS, ORDER_DOT } from '../lib/store';
import { useOrderExperience } from './OrderExperience';
import { EDITABLE_ORDER_STATUSES } from '../lib/orderStatus';

export default function OrderStatusSheet({ order, onClose, onSaved }) {
  const insets = useSafeAreaInsets();
  const { changeStatus } = useOrderExperience();
  const currentStatus = order.status === 'ready' ? 'delivered' : order.status;
  const [draft, setDraft] = useState(currentStatus);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const close = () => { if (!pending.current) onClose(); };
  const save = async () => {
    if (pending.current || draft === currentStatus) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      await changeStatus(order, draft, onSaved);
      onClose();
    } catch (err) {
      setError(err.message || 'No se pudo guardar el estado.');
      pending.current = false;
      setSaving(false);
    }
  };
  const disabled = saving || draft === currentStatus;
  return <Modal visible animationType="slide" presentationStyle="pageSheet"
    allowSwipeDismissal={!saving} onRequestClose={close}>
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]} accessibilityViewIsModal>
        <ScreenHeader title="Estado del pedido" onClose={close} closeDisabled={saving} style={{ marginHorizontal: -20 }} />
        <ScrollView showsVerticalScrollIndicator={false} style={s.options} contentContainerStyle={s.optionsContent}>
          <View accessibilityRole="radiogroup" accessibilityLabel="Estado del pedido">
            {EDITABLE_ORDER_STATUSES.map(status => <Pressable key={status} disabled={saving}
              accessibilityRole="radio" accessibilityLabel={STATUS_LABELS[status]}
              accessibilityState={{ checked: draft === status, disabled: saving }}
              onPress={() => { setDraft(status); setError(''); }}
              style={({ pressed }) => [s.option, draft === status && s.selected, pressed && s.pressed]}>
              <View style={[s.dot, { backgroundColor: ORDER_DOT[status] }]} />
              <Text style={[s.optionText, draft === status && s.selectedText]}>{STATUS_LABELS[status]}</Text>
              <View style={[s.radio, draft === status && s.radioChecked]}>
                {draft === status && <Check size={13} color="#fff" strokeWidth={3} />}
              </View>
            </Pressable>)}
          </View>
        </ScrollView>
        {draft === 'refunded' && <Text style={s.explanation}>Este cambio actualiza el pedido. La devolución del dinero debe registrarse en el sistema de cobro.</Text>}
        {error ? <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text> : null}
        <Pressable onPress={save} disabled={disabled} accessibilityRole="button" accessibilityLabel="Guardar estado"
          accessibilityState={{ disabled, busy: saving }} style={({ pressed }) => [s.save, disabled && s.disabled, pressed && s.pressed]}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveText}>Guardar</Text>}
        </Pressable>
      </View>
  </Modal>;
}
const s = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: SCREEN_BACKGROUND, padding: 20, paddingTop: 0 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  headingCopy: { flex: 1 }, title: { fontSize: 23, lineHeight: 29, fontWeight: '700', color: '#111', letterSpacing: -0.5 },
  subtitle: { marginTop: 4, fontSize: 14, color: '#6E6E73' },
  close: { borderRadius: BUTTON_RADIUS,  width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E5E5EA', },
  options: { flex: 1 }, optionsContent: { paddingTop: 12, paddingBottom: 4 },
  option: { borderRadius: BUTTON_RADIUS,  flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, padding: 14,  marginBottom: 6, backgroundColor: '#fff', borderWidth: 1, borderColor: 'transparent' },
  selected: { borderColor: '#111' }, optionText: { flex: 1, fontSize: 15, lineHeight: 20, color: '#3A3A3C' }, selectedText: { color: '#111', fontWeight: '600' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: '#C7C7CC', alignItems: 'center', justifyContent: 'center' },
  radioChecked: { borderColor: '#111', backgroundColor: '#111' },
  save: { borderRadius: BUTTON_RADIUS,  minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: 16,  backgroundColor: BUTTON_PRIMARY },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '600' }, disabled: { opacity: 0.4 }, pressed: { opacity: 0.65 },
  explanation: { fontSize: 13, lineHeight: 19, color: '#6E6E73', marginTop: 12 },
  error: { fontSize: 13, lineHeight: 19, color: '#B42318', marginTop: 12 },
});
