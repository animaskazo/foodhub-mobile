import { BUTTON_RADIUS, BUTTON_PRIMARY } from '../lib/buttonTheme';
import React from 'react';
import { View, Text, Image, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { ArrowRight } from 'lucide-react-native';

export default function OrderActionButton({ label, onPress, busy = false, disabled = false, secondary = false, variant, Icon = ArrowRight, small = false, accessibilityLabel }) {
  const appearance = variant || (secondary ? 'outline' : 'primary');
  const color = appearance === 'primary' ? '#fff' : '#1A1A1A';
  return <Pressable onPress={onPress} disabled={busy || disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel || label}
    accessibilityState={{ busy, disabled: busy || disabled }} hitSlop={small ? 8 : undefined} style={({ pressed }) => [s.button, small && s.smallButton, pressed && { opacity: 0.65 }, (busy || disabled) && { opacity: 0.6 }]}>
    <View style={[s.face, small && s.smallFace, appearance === 'outline' && s.secondary, appearance === 'muted' && s.secondary]}>
      <Text style={[s.text, small && s.smallText, { color }]}>{label}</Text>
      {(busy || Icon) && <View style={[s.icon, small && s.smallIcon]}>{busy ? <ActivityIndicator color={color} size="small" style={small ? s.smallSpinner : s.spinner} /> : small && appearance === 'primary' && Icon === ArrowRight ? <Image source={require('../assets/figma/action-arrow.png')} style={s.smallIcon} resizeMode="contain" /> : <Icon size={small ? 12 : 15} color={color} />}</View>}
    </View>
  </Pressable>;
}
const s = StyleSheet.create({
  button: { borderRadius: BUTTON_RADIUS,  minHeight: 44, alignSelf: 'flex-start', maxWidth: '100%', justifyContent: 'center' },
  smallButton: { minHeight: 28 },
  face: { borderRadius: BUTTON_RADIUS,  flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6,  backgroundColor: BUTTON_PRIMARY, maxWidth: '100%', borderWidth: 1, borderColor: '#111' },
  smallFace: { minHeight: 28, gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 0 }, smallText: { fontSize: 10, lineHeight: 12 }, smallIcon: { width: 12, height: 12 },
  secondary: { backgroundColor: '#fff', borderColor: '#EDEDED', borderWidth: 1 },
  text: { flexShrink: 1, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  // El spinner nativo de iOS mide 20 pt y no tiene un tamaño menor: se escala al tamaño del ícono que reemplaza.
  spinner: { transform: [{ scale: 0.75 }] },
  smallSpinner: { transform: [{ scale: 0.6 }] },
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
});
