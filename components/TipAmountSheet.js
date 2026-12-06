import React, { useEffect, useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from './ScreenHeader';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import { fmtMoney } from '../lib/store';

const ERROR = '#C62828';
const digits = text => text.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 7);

/**
 * "Otro monto" de propina: el monto se escribe grande, centrado y siempre visible
 * sobre el teclado numérico (antes el campo quedaba debajo de las opciones y el
 * teclado lo tapaba). Muestra a qué porcentaje del consumo equivale y no deja
 * usar una propina mayor que el consumo.
 */
// Cursor que parpadea como el de iOS (corre en el hilo nativo).
function Caret() {
  const blink = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(500), Animated.timing(blink, { toValue: 0, duration: 1, useNativeDriver: true }),
      Animated.delay(500), Animated.timing(blink, { toValue: 1, duration: 1, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [blink]);
  return <Animated.View style={[s.caret, { opacity: blink }]} />;
}

export default function TipAmountSheet({ initial = '', consumption = 0, onDone, onClose }) {
  const [value, setValue] = useState(initial ? String(initial) : '');
  const input = useRef(null);
  const insets = useSafeAreaInsets();
  const amount = Number(value) || 0;
  const tooHigh = amount > consumption;
  const percent = consumption > 0 && amount > 0 ? Math.round((amount / consumption) * 100) : 0;
  const disabled = !amount || tooHigh;
  const confirm = () => { if (!disabled) onDone(String(amount)); };

  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}
    onShow={() => setTimeout(() => input.current?.focus(), 50)}>
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenHeader variant="sheet" title="Otro monto" onClose={onClose} />
      <View style={s.content}>
        <Text style={s.label}>Propina</Text>
        {/* El monto se dibuja como texto centrado (con su cursor) y un campo invisible
            recibe el teclado: así el número siempre se ve completo y centrado. */}
        <Pressable onPress={() => input.current?.focus()} style={s.amountRow} accessible={false}>
          <Text style={[s.amount, !amount && s.placeholder, tooHigh && s.error]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {`$${amount ? amount.toLocaleString('es-CL') : '0'}`}
          </Text>
          <Caret />
          <TextInput ref={input} value={value} onChangeText={text => setValue(digits(text))}
            keyboardType="number-pad" returnKeyType="done" onSubmitEditing={confirm} caretHidden
            style={s.hiddenInput} accessibilityLabel="Monto de la propina" accessibilityHint={`Consumo ${fmtMoney(consumption)}`} />
        </Pressable>
        <Text style={[s.detail, tooHigh && s.error]} accessibilityLiveRegion="polite">
          {tooHigh ? 'La propina no puede superar el consumo.'
            : percent ? `${percent}% de un consumo de ${fmtMoney(consumption)}` : `Consumo ${fmtMoney(consumption)}`}
        </Text>
      </View>
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Pressable onPress={confirm} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}
          style={({ pressed }) => [s.button, disabled && s.buttonDisabled, pressed && s.buttonPressed]}>
          <Text style={s.buttonText}>{amount && !tooHigh ? `Usar ${fmtMoney(amount)} de propina` : 'Usar propina'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  label: { fontSize: 17, color: '#6E6E73' },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 6, maxWidth: '100%' },
  amount: { flexShrink: 1, fontSize: 56, lineHeight: 66, fontWeight: '700', color: '#111', letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  caret: { width: 3, height: 52, borderRadius: 1.5, backgroundColor: '#0649D9', marginLeft: 3 },
  hiddenInput: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  placeholder: { color: '#C7C7CC' },
  detail: { fontSize: 15, lineHeight: 20, color: '#6E6E73', marginTop: 10, textAlign: 'center' },
  error: { color: ERROR },
  footer: { paddingHorizontal: 20, paddingTop: 8 },
  button: { minHeight: 56, borderRadius: BUTTON_RADIUS, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  buttonDisabled: { opacity: 0.35 },
  buttonPressed: { opacity: 0.75 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
});
