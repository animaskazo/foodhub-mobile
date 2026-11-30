import { BUTTON_RADIUS, BUTTON_PRIMARY } from '../lib/buttonTheme';
import React from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { ArrowRight } from 'lucide-react-native';

export default function OrderActionButton({ label, onPress, busy = false, disabled = false, secondary = false, Icon = ArrowRight, accessibilityLabel }) {
  const color = secondary ? '#111' : '#fff';
  return <Pressable onPress={onPress} disabled={busy || disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel || label}
    accessibilityState={{ busy, disabled: busy || disabled }} style={({ pressed }) => [s.button, pressed && { opacity: 0.65 }, (busy || disabled) && { opacity: 0.6 }]}>
    <View style={[s.face, secondary && s.secondary]}>
      <Text style={[s.text, { color }]}>{label}</Text>
      <View style={s.icon}>{busy ? <ActivityIndicator color={color} size="small" /> : <Icon size={15} color={color} />}</View>
    </View>
  </Pressable>;
}
const s = StyleSheet.create({
  button: { borderRadius: BUTTON_RADIUS,  minHeight: 44, alignSelf: 'flex-start', maxWidth: '100%', justifyContent: 'center' },
  face: { borderRadius: BUTTON_RADIUS,  flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6,  backgroundColor: BUTTON_PRIMARY, maxWidth: '100%', borderWidth: 1, borderColor: '#111' },
  secondary: { backgroundColor: '#fff', borderColor: '#D1D1D6' },
  text: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
});
