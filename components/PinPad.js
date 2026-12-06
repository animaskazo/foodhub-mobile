import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Delete } from 'lucide-react-native';
import { PIN_LENGTH } from '../lib/pin';

export { PIN_LENGTH };
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
const ERROR = '#C62828';

export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub?.remove?.();
  }, []);
  return reduce;
}

/**
 * Puntos del PIN. Cada vez que `errorKey` cambia (PIN incorrecto o que no coincide),
 * en el mismo instante: los puntos se ponen rojos, vibra con error y, si no está
 * activado "Reducir movimiento", se sacuden. Con Reducir movimiento queda solo el color.
 */
export function PinDots({ value, errorKey = 0, length = PIN_LENGTH }) {
  const offset = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!errorKey) return undefined;
    setError(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    if (!reduceMotion) {
      offset.setValue(0);
      Animated.sequence([12, -12, 8, -8, 4, 0].map(toValue => Animated.timing(offset, { toValue, duration: 45, useNativeDriver: true }))).start();
    }
    const timer = setTimeout(() => setError(false), 700);
    return () => clearTimeout(timer);
  }, [errorKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View style={[styles.dots, { transform: [{ translateX: offset }] }]}
    accessible accessibilityLabel={`${value.length} de ${length} dígitos ingresados`}>
    {Array.from({ length }, (_, index) => <View key={index}
      style={[styles.dot, index < value.length && styles.dotFilled, error && styles.dotError, error && index < value.length && styles.dotErrorFilled]} />)}
  </Animated.View>;
}

/**
 * Teclado numérico tipo código de desbloqueo de iOS. Cada dígito se registra al
 * apoyar el dedo (no al soltar), como el teclado del sistema; sin vibración por
 * tecla: la vibración queda para el error y el éxito. Mantener "borrar" limpia todo.
 */
export default function PinPad({ value, onChange, disabled, length = PIN_LENGTH }) {
  const add = key => { if (!disabled && value.length < length) onChange(value + key); };
  const remove = () => { if (!disabled && value) onChange(value.slice(0, -1)); };
  const clear = () => { if (!disabled && value) onChange(''); };
  return <View style={styles.pad}>
    {KEYS.map((key, index) => {
      if (key === '') return <View key={index} style={styles.key} />;
      if (key === 'del') return <Pressable key={index} onPress={remove} onLongPress={clear} disabled={disabled || !value}
        accessibilityRole="button" accessibilityLabel="Borrar" accessibilityHint="Mantén presionado para borrar todo"
        style={({ pressed }) => [styles.key, pressed && styles.deletePressed]}>
        <Delete size={26} color={value && !disabled ? '#111' : '#C7C7CC'} strokeWidth={1.8} />
      </Pressable>;
      // Sin demora de pulsación (por defecto web espera 50 ms y pierde toques rápidos).
      return <Pressable key={index} onPressIn={() => add(key)} disabled={disabled} delayPressIn={0} unstable_pressDelay={0}
        accessibilityRole="keyboardkey" accessibilityLabel={key}
        style={({ pressed }) => [styles.key, styles.digitKey, pressed && styles.keyPressed]}>
        <Text style={[styles.digit, disabled && styles.digitDisabled]} maxFontSizeMultiplier={1.25}>{key}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 18, paddingVertical: 10 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: '#111' },
  dotFilled: { backgroundColor: '#111' },
  dotError: { borderColor: ERROR },
  dotErrorFilled: { backgroundColor: ERROR },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 24, rowGap: 14, maxWidth: 3 * 78 + 2 * 24, alignSelf: 'center' },
  key: { width: 78, height: 78, borderRadius: 39, alignItems: 'center', justifyContent: 'center' },
  digitKey: { backgroundColor: '#fff' },
  keyPressed: { backgroundColor: '#D9D9D6' },
  deletePressed: { opacity: 0.5 },
  digit: { fontSize: 32, fontWeight: '400', color: '#111', fontVariant: ['tabular-nums'] },
  digitDisabled: { color: '#C7C7CC' },
});
