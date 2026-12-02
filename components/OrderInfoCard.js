import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function OrderInfoCard({ title, action, children, bodyGap = 8 }) {
  return <View style={s.card}>
    <View style={[s.heading, !!children && { marginBottom: bodyGap }]}>
      <Text style={s.title} accessibilityRole="header">{title}</Text>{action}
    </View>{children}
  </View>;
}
const s = StyleSheet.create({
  card: { padding: 16, borderRadius: 12, backgroundColor: '#fff', marginBottom: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, withBody: { marginBottom: 8 },
  title: { flex: 1, fontSize: 14, lineHeight: 17, letterSpacing: -0.42, fontWeight: '600', color: '#111' },
});
