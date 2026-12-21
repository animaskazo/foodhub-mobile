import React from 'react';
import { Modal, View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Check } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from './ScreenHeader';
import { ORDER_FILTERS } from '../lib/orderFilters';
import { SCREEN_BACKGROUND } from '../lib/surfaces';

// Hoja de filtro de una sola opción. Por defecto, tipos de pedido; también la usan Gastos (title/options).
export default function OrderFilterSheet({ value, onChange, onClose, title = 'Tipo de pedido', options = ORDER_FILTERS }) {
  const insets = useSafeAreaInsets();
  return <Modal visible animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={onClose}>
    <View style={s.sheet} accessibilityViewIsModal>
      <ScreenHeader title={title} onClose={onClose} />
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: Math.max(20, insets.bottom) }]}>
        <View accessibilityRole="radiogroup" accessibilityLabel={title} style={s.options}>
          {options.map(({ id, label }) => <Pressable key={id} accessibilityRole="radio"
            accessibilityState={{ checked: value === id }} onPress={() => { onChange(id); onClose(); }}
            style={({ pressed }) => [s.option, pressed && { opacity: 0.55 }]}>
            <Text style={[s.label, value === id && s.selected]}>{label}</Text>
            {value === id && <Check size={21} color="#111" />}
          </Pressable>)}
        </View>
      </ScrollView>
    </View>
  </Modal>;
}
const s = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 20, paddingTop: 8 },
  options: { backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden' },
  option: { minHeight: 56, paddingHorizontal: 18, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ECECEC' },
  label: { flex: 1, fontSize: 17, color: '#3A3A3C' }, selected: { color: '#111', fontWeight: '600' },
});
