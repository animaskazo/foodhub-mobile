import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Delete } from 'lucide-react-native';

export const PIN_LENGTH = 6;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

// Puntos del PIN. `shake` cambia (p. ej. un contador) cada vez que el PIN es incorrecto.
export function PinDots({ value, shake = 0, length = PIN_LENGTH }) {
  const offset = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!shake) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (reduce) return;
      offset.setValue(0);
      Animated.sequence([10, -10, 8, -8, 4, 0].map(toValue => Animated.timing(offset, { toValue, duration: 50, useNativeDriver: true }))).start();
    }).catch(() => {});
  }, [shake, offset]);
  return <Animated.View style={[styles.dots, { transform: [{ translateX: offset }] }]}
    accessible accessibilityLabel={`${value.length} de ${length} dígitos ingresados`}>
    {Array.from({ length }, (_, index) => <View key={index} style={[styles.dot, index < value.length && styles.dotFilled]} />)}
  </Animated.View>;
}

// Teclado numérico tipo código de desbloqueo de iOS: sin teclado del sistema, teclas grandes.
export default function PinPad({ value, onChange, disabled, length = PIN_LENGTH }) {
  const press = key => {
    if (disabled) return;
    if (key === 'del') { if (value) onChange(value.slice(0, -1)); }
    else if (value.length < length) onChange(value + key);
    else return;
    Haptics.selectionAsync().catch(() => {});
  };
  return <View style={styles.pad}>
    {KEYS.map((key, index) => key === '' ? <View key={index} style={styles.key} /> : (
      <Pressable key={index} onPress={() => press(key)} disabled={disabled || (key === 'del' && !value)}
        accessibilityRole="button" accessibilityLabel={key === 'del' ? 'Borrar' : key}
        style={({ pressed }) => [styles.key, key !== 'del' && styles.digitKey, pressed && styles.keyPressed]}>
        {key === 'del' ? <Delete size={26} color={value ? '#111' : '#C7C7CC'} strokeWidth={1.8} />
          : <Text style={[styles.digit, disabled && styles.digitDisabled]}>{key}</Text>}
      </Pressable>
    ))}
  </View>;
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 16, paddingVertical: 8 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: '#111' },
  dotFilled: { backgroundColor: '#111' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 24, rowGap: 14, maxWidth: 3 * 78 + 2 * 24, alignSelf: 'center' },
  key: { width: 78, height: 78, borderRadius: 39, alignItems: 'center', justifyContent: 'center' },
  digitKey: { backgroundColor: '#fff' },
  keyPressed: { backgroundColor: '#D9D9D6' },
  digit: { fontSize: 32, fontWeight: '400', color: '#111', fontVariant: ['tabular-nums'] },
  digitDisabled: { color: '#C7C7CC' },
});
