import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dayToStart } from '../lib/discounts';

const pad = n => String(n).padStart(2, '0');
const toDay = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const addDays = (value, days) => { const d = dayToStart(value); d.setDate(d.getDate() + days); return toDay(d); };

// Android: sin selector nativo en la app, se ajusta la fecha por días (−/+) desde hoy.
export default function DiscountDateField({ label, value, onChange, minimumDate }) {
  const floor = minimumDate || toDay(new Date());
  return <View style={s.row}>
    <Text style={s.label}>{label}</Text>
    {value ? <View style={s.right}>
      <Pressable onPress={() => { const prev = addDays(value, -1); if (prev >= floor) onChange(prev); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Un día antes" style={s.step}><Text style={s.stepText}>−</Text></Pressable>
      <Text style={s.value}>{dayToStart(value).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
      <Pressable onPress={() => onChange(addDays(value, 1))} hitSlop={8} accessibilityRole="button" accessibilityLabel="Un día después" style={s.step}><Text style={s.stepText}>+</Text></Pressable>
      <Pressable onPress={() => onChange('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Quitar fecha ${label.toLowerCase()}`}><Text style={s.remove}>Quitar</Text></Pressable>
    </View> : <Pressable onPress={() => onChange(floor)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Elegir fecha ${label.toLowerCase()}`}>
      <Text style={s.add}>Elegir fecha</Text>
    </Pressable>}
  </View>;
}

const s = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontSize: 15, color: '#111' },
  value: { fontSize: 15, fontWeight: '600', color: '#111' },
  step: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#F2F2F7', alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 18, fontWeight: '600', color: '#111' },
  add: { fontSize: 15, fontWeight: '600', color: '#111' },
  remove: { fontSize: 14, fontWeight: '600', color: '#8E8E93' },
});
