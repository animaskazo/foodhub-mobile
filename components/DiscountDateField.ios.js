import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { DatePicker, Host } from '@expo/ui/swift-ui';
import { dayToStart } from '../lib/discounts';

const pad = n => String(n).padStart(2, '0');
const toDay = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// Fecha de calendario opcional (AAAA-MM-DD) con el selector compacto de iOS.
export default function DiscountDateField({ label, value, onChange, minimumDate }) {
  return <View style={s.row}>
    <Text style={s.label}>{label}</Text>
    {value ? <View style={s.right}>
      <Host matchContents>
        <DatePicker selection={dayToStart(value)} displayedComponents={['date']}
          range={minimumDate ? { start: dayToStart(minimumDate) } : undefined}
          onDateChange={date => onChange(toDay(date))} />
      </Host>
      <Pressable onPress={() => onChange('')} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Quitar fecha ${label.toLowerCase()}`}
        style={({ pressed }) => pressed && s.pressed}>
        <Text style={s.remove}>Quitar</Text>
      </Pressable>
    </View> : <Pressable onPress={() => onChange(minimumDate || toDay(new Date()))} hitSlop={8} accessibilityRole="button"
      accessibilityLabel={`Elegir fecha ${label.toLowerCase()}`} style={({ pressed }) => pressed && s.pressed}>
      <Text style={s.add}>Elegir fecha</Text>
    </Pressable>}
  </View>;
}

const s = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { fontSize: 15, color: '#111' },
  add: { fontSize: 15, fontWeight: '600', color: '#111' },
  remove: { fontSize: 14, fontWeight: '600', color: '#8E8E93' },
  pressed: { opacity: 0.6 },
});
