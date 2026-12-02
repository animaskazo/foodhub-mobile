import { SCREEN_BACKGROUND } from '../lib/surfaces';
import React, { useRef, useState } from 'react';
import { Modal, View, Text, TextInput, Pressable, ScrollView, Keyboard, ActivityIndicator, StyleSheet } from 'react-native';
import { Ticket, CircleCheck, CircleAlert } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import ScreenHeader from './ScreenHeader';
import { BUTTON_RADIUS } from '../lib/buttonTheme';

export default function CouponSheet({ onClose, onApply, initialCode = '' }) {
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const input = useRef(null);
  const insets = useSafeAreaInsets();
  const scroll = useRef(null);
  const close = () => { if (!lock.current) { Keyboard.dismiss(); onClose(); } };
  const apply = async () => {
    if (!code.trim() || lock.current || success) return;
    lock.current = true; setBusy(true); setError('');
    try {
      await onApply(code.trim()); Keyboard.dismiss(); setSuccess(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      setError(err.message || 'Ese cupón no se pudo aplicar. Revisa el código e inténtalo otra vez.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally { lock.current = false; setBusy(false); }
  };
  return <Modal visible animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!busy} onRequestClose={close} onShow={() => input.current?.focus()}>
    <View style={s.screen}>
      <ScreenHeader title={success ? '¡Cupón aplicado!' : 'Ingresa tu cupón'} onClose={close} closeDisabled={busy} />
      <ScrollView ref={scroll} style={s.scroll} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: Math.max(insets.bottom, 20) }]} >
        <View style={s.ticket}>
          {success ? <CircleCheck size={28} color="#187A3D" /> : <Ticket size={28} color="#111" />}
          <Text style={s.title}>{success ? 'Tu descuento está listo' : '¿Tienes un código?'}</Text>
          <Text style={s.hint}>{success ? 'Ya lo aplicamos al total de tu pedido.' : 'Ingresa tu cupón para aplicar el descuento.'}</Text>
          {success ? <Text style={s.code}>{code}</Text> : <TextInput ref={input} style={s.input} value={code} editable={!busy}
            onChangeText={text => { setCode(text.toUpperCase().replace(/\s+/g, '')); setError(''); }}
            placeholder="TU CÓDIGO" autoCapitalize="characters" autoCorrect={false} returnKeyType="done" onSubmitEditing={apply} accessibilityLabel="Código del cupón" />}
        </View>
        <View style={s.feedback} accessibilityLiveRegion="polite">{busy ? <Text style={s.hint}>Buscando tu descuento…</Text> : !!error && <View style={s.errorRow}><CircleAlert size={18} color="#B42318" /><Text style={s.error}>{error}</Text></View>}</View>
      <View style={s.footer}>
        <Pressable onPress={success ? close : apply} disabled={busy || (!success && !code.trim())} accessibilityRole="button"
          accessibilityState={{ disabled: busy || (!success && !code.trim()), busy }} style={({ pressed }) => [s.button, (busy || (!success && !code.trim())) && { opacity: 0.4 }, pressed && { opacity: 0.65 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>{success ? 'Volver al pedido' : 'Validar cupón'}</Text>}
        </Pressable>
      </View>
    </ScrollView>
    </View>
  </Modal>;
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND }, scroll: { flex: 1, minHeight: 0 }, content: { padding: 20 },
  ticket: { backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderStyle: 'dashed', borderColor: '#D1D1D6', padding: 18, alignItems: 'center', gap: 12 },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '600', color: '#111', textAlign: 'center' }, hint: { color: '#6E6E73', fontSize: 14, lineHeight: 21, textAlign: 'center' },
  input: { width: '100%', minHeight: 54, borderRadius: BUTTON_RADIUS, borderWidth: 1, borderColor: '#D1D1D6', paddingHorizontal: 20, color: '#111', fontSize: 18, fontWeight: '600', textAlign: 'center', marginTop: 8 },
  code: { fontSize: 20, fontWeight: '600', color: '#187A3D', marginTop: 8 }, feedback: { paddingTop: 12 }, errorRow: { flexDirection: 'row', gap: 8 }, error: { flex: 1, color: '#B42318', fontSize: 14, lineHeight: 21 },
  footer: { paddingTop: 16, paddingBottom: 16 }, button: { minHeight: 52, borderRadius: BUTTON_RADIUS, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', padding: 14 }, buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
