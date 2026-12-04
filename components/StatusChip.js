import React from 'react';
import { View, Text, Image, Pressable, StyleSheet } from 'react-native';

export default function StatusChip({ label, dotColor, Icon, iconSource, tone = 'neutral', onPress, accessibilityLabel }) {
  const face = <View style={[s.face, dotColor && s.status, s[tone]]}>
    {dotColor && <View style={[s.dot, { backgroundColor: dotColor }]} />}
    {iconSource ? <Image source={iconSource} style={s.icon} resizeMode="contain" /> : Icon ? <Icon size={12} color="#000" strokeWidth={1.8} /> : null}
    <Text style={[s.text, tone === 'danger' && s.dangerText]}>{label}</Text>
  </View>;
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel || label}
    hitSlop={10} style={({ pressed }) => pressed && { opacity: 0.6 }}>{face}</Pressable> : face;
}
const s = StyleSheet.create({
  face: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, borderRadius: 100, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: '#F2F2F7', maxWidth: '100%' },
  status: { paddingHorizontal: 6, gap: 4 },
  dot: { width: 12, height: 12, borderRadius: 6 }, icon: { width: 12, height: 12 },
  text: { flexShrink: 1, fontSize: 10, lineHeight: 12, color: '#000' },
  positive: { backgroundColor: 'rgba(52,199,89,0.1)' },
  danger: { backgroundColor: 'rgba(255,56,60,0.05)' }, dangerText: { color: '#FF383C' },
});
