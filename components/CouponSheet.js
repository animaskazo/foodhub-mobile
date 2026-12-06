import React, { useRef, useState } from 'react';
import {
  AccessibilityInfo, ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { CircleAlert, Ticket, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import ScreenHeader from './ScreenHeader';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import { useReduceMotion } from './PinPad';

const ERROR = '#C62828';

/**
 * Ingresar un cupón (apple-design): una sola tarea, sin pasos extra.
 * - El teclado se abre solo; el código se escribe grande y en mayúsculas.
 * - "Aplicar" queda sobre el teclado y también funciona con la tecla Ir.
 * - Error: borde y mensaje en rojo + vibración + sacudida, en el mismo instante
 *   (con Reducir movimiento, sin sacudida). Se anuncia a VoiceOver.
 * - Éxito: la hoja se cierra de inmediato y el cupón aparece en el total; no hay
 *   pantalla de "¡Listo!" intermedia que haya que cerrar.
 */
export default function CouponSheet({ onClose, onApply, initialCode = '' }) {
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const input = useRef(null);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const shake = useRef(new Animated.Value(0)).current;
  const close = () => { if (!lock.current) onClose(); };

  const fail = message => {
    setError(message);
    AccessibilityInfo.announceForAccessibility?.(message);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    if (!reduceMotion) {
      shake.setValue(0);
      Animated.sequence([10, -10, 7, -7, 3, 0].map(toValue => Animated.timing(shake, { toValue, duration: 45, useNativeDriver: true }))).start();
    }
  };

  const apply = async () => {
    const clean = code.trim();
    if (!clean || lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try {
      await onApply(clean);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      lock.current = false;
      onClose();
      return;
    } catch (err) {
      fail(err.message || 'Ese cupón no se pudo aplicar. Revisa el código.');
    }
    lock.current = false;
    setBusy(false);
    input.current?.focus();
  };

  const empty = !code.trim();
  return <Modal visible animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal={!busy} onRequestClose={close}
    onShow={() => setTimeout(() => input.current?.focus(), 50)}>
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader variant="sheet" title="Agregar cupón" onClose={close} closeDisabled={busy} />
      <View style={s.content}>
        <View style={s.badge}><Ticket size={26} color="#111" strokeWidth={1.8} /></View>
        <Text style={s.hint}>Escribe el código tal como aparece en el cupón.</Text>

        <Animated.View style={[s.field, error && s.fieldError, { transform: [{ translateX: shake }] }]}>
          <TextInput ref={input} style={s.input} value={code} editable={!busy}
            onChangeText={text => { setCode(text.toUpperCase().replace(/\s+/g, '')); if (error) setError(''); }}
            placeholder="CÓDIGO" placeholderTextColor="#C7C7CC" autoCapitalize="characters" autoCorrect={false}
            autoComplete="off" spellCheck={false} maxLength={32} returnKeyType="go" onSubmitEditing={apply}
            accessibilityLabel="Código del cupón" accessibilityHint="Toca Aplicar cupón para validarlo" />
          {!empty && !busy && <Pressable onPress={() => { setCode(''); setError(''); input.current?.focus(); }} hitSlop={8}
            accessibilityRole="button" accessibilityLabel="Borrar código" style={s.clear}>
            <X size={14} color="#fff" strokeWidth={3} />
          </Pressable>}
        </Animated.View>

        <View style={s.feedback}>
          {error ? <View style={s.errorRow}><CircleAlert size={16} color={ERROR} /><Text style={s.error}>{error}</Text></View> : null}
        </View>
      </View>

      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Pressable onPress={apply} disabled={busy || empty} accessibilityRole="button"
          accessibilityState={{ disabled: busy || empty, busy }}
          style={({ pressed }) => [s.button, (busy || empty) && s.buttonDisabled, pressed && s.buttonPressed]}>
          {busy ? <ActivityIndicator color="#fff" accessibilityLabel="Validando cupón" /> : <Text style={s.buttonText}>Aplicar cupón</Text>}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { flex: 1, alignItems: 'center', paddingHorizontal: 24, paddingTop: 28 },
  badge: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 15, lineHeight: 21, color: '#6E6E73', textAlign: 'center', marginTop: 14, marginBottom: 24 },
  field: { alignSelf: 'stretch', overflow: 'hidden', flexDirection: 'row', alignItems: 'center', minHeight: 64, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1.5, borderColor: 'transparent', paddingHorizontal: 16 },
  fieldError: { borderColor: ERROR },
  input: { flex: 1, minWidth: 0, width: '100%', minHeight: 60, fontSize: 24, fontWeight: '700', letterSpacing: 2, color: '#111', textAlign: 'center', paddingHorizontal: 28 },
  clear: { position: 'absolute', right: 16, width: 22, height: 22, borderRadius: 11, backgroundColor: '#C7C7CC', alignItems: 'center', justifyContent: 'center' },
  feedback: { minHeight: 44, width: '100%', paddingTop: 10, paddingHorizontal: 4 },
  errorRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 6 },
  error: { flexShrink: 1, color: ERROR, fontSize: 14, lineHeight: 19, textAlign: 'center' },
  footer: { paddingHorizontal: 20, paddingTop: 8 },
  button: { minHeight: 56, borderRadius: BUTTON_RADIUS, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  buttonDisabled: { opacity: 0.35 },
  buttonPressed: { opacity: 0.75 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
});
