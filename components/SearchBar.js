import React, { useRef } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';
import { BUTTON_RADIUS } from '../lib/buttonTheme';

// Búsqueda igual en toda la app (la del POS):
// - La lupa del encabezado abre la barra; si ya está abierta, vuelve a poner el foco.
// - Campo de 44 pt con lupa, texto de 17 pt y botón gris para borrar (deja el foco).
// - «Cancelar» a la derecha borra, cierra la barra y baja el teclado.
export function SearchButton({ open, onPress, label }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
    onPress={onPress} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
    <Search size={20} color={open ? '#111' : '#737373'} />
  </Pressable>;
}

export default function SearchBar({ value, onChangeText, onCancel, placeholder, inputRef, style }) {
  const ownRef = useRef(null);
  const ref = inputRef || ownRef;
  const cancel = () => { Keyboard.dismiss(); onCancel(); };
  return <View style={[styles.row, style]}>
    <View style={styles.field}>
      <Search size={17} color="#8E8E93" />
      <TextInput
        ref={ref}
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#8E8E93"
        accessibilityLabel={placeholder}
        autoFocus
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        enablesReturnKeyAutomatically
        onSubmitEditing={Keyboard.dismiss}
      />
      {value ? <Pressable onPress={() => { onChangeText(''); ref.current?.focus(); }} hitSlop={10}
        accessibilityRole="button" accessibilityLabel="Borrar búsqueda" style={({ pressed }) => [styles.clear, pressed && styles.pressed]}>
        <X size={12} color="#fff" strokeWidth={3} />
      </Pressable> : null}
    </View>
    <Pressable onPress={cancel} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancelar búsqueda"
      style={({ pressed }) => pressed && styles.pressed}>
      <Text style={styles.cancel}>Cancelar</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 12 },
  field: { flex: 1, height: 44, borderRadius: BUTTON_RADIUS, backgroundColor: '#E8E8E5', paddingLeft: 14, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, height: 44, fontSize: 17, color: '#000', padding: 0 },
  clear: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#A1A1A6', alignItems: 'center', justifyContent: 'center' },
  cancel: { fontSize: 15, fontWeight: '600', color: '#111' },
});
