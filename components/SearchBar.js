import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Search, X } from 'lucide-react-native';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import { CONTROL_FILL, SCREEN_BACKGROUND } from '../lib/surfaces';
import { useReduceMotion } from './PinPad';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

// Búsqueda igual en toda la app (la del POS):
// - La lupa del encabezado abre la barra; si ya está abierta, vuelve a poner el foco.
// - Campo de 44 pt con lupa, texto de 17 pt y botón gris para borrar (deja el foco).
// - «Cancelar» a la derecha borra, cierra la barra y baja el teclado.
// - Microanimación: el campo baja 8 pt y aparece (220 ms) y «Cancelar» entra desde la
//   derecha un instante después; al cancelar ambos se desvanecen (140 ms) antes de cerrar.
//   Hilo nativo; con «Reducir movimiento» solo hay fundido.
//
// Uso en cualquier pantalla:
//   const search = useSearch();
//   <SearchButton search={search} label="Buscar productos" />        (en el encabezado)
//   <SearchBar search={search} placeholder="Buscar productos" />      (debajo; se muestra sola)
//   search.query → texto a filtrar · search.setQuery('') para limpiar desde fuera.
export function useSearch({ onClose } = {}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef(null);
  const toggle = () => (open ? inputRef.current?.focus() : setOpen(true));
  const close = () => { setQuery(''); setOpen(false); onClose?.(); };
  return { query, setQuery, open, inputRef, toggle, close };
}

export function SearchButton({ search, open = search?.open, onPress = search?.toggle, label }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }}
    onPress={onPress} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
    <Search size={20} color={open ? '#111' : '#737373'} />
  </Pressable>;
}

export default function SearchBar({ search, ...props }) {
  if (search && !search.open) return null;
  return <SearchField value={search?.query} onChangeText={search?.setQuery} onCancel={search?.close}
    inputRef={search?.inputRef} {...props} />;
}

function SearchField({ value, onChangeText, onCancel, placeholder, inputRef, style }) {
  const ownRef = useRef(null);
  const ref = inputRef || ownRef;
  const reduceMotion = useReduceMotion();
  const [field] = useState(() => new Animated.Value(0));
  const [action] = useState(() => new Animated.Value(0));
  const closing = useRef(false);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(field, { toValue: 1, duration: 220, easing: EASE_OUT, useNativeDriver: true }),
      Animated.timing(action, { toValue: 1, duration: 220, delay: reduceMotion ? 0 : 40, easing: EASE_OUT, useNativeDriver: true }),
    ]).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cancel = () => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    Animated.parallel([
      Animated.timing(field, { toValue: 0, duration: 140, easing: EASE_OUT, useNativeDriver: true }),
      Animated.timing(action, { toValue: 0, duration: 140, easing: EASE_OUT, useNativeDriver: true }),
    ]).start(() => onCancel());
  };
  const shift = (anim, from) => (reduceMotion ? [] : [anim.interpolate({ inputRange: [0, 1], outputRange: [from, 0] })]);

  return <View style={[styles.row, style]}>
    <Animated.View style={[styles.field, { opacity: field, transform: shift(field, -8).map(v => ({ translateY: v })) }]}>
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
    </Animated.View>
    <Animated.View style={{ opacity: action, transform: shift(action, 12).map(v => ({ translateX: v })) }}>
      <Pressable onPress={cancel} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancelar búsqueda"
        style={({ pressed }) => pressed && styles.pressed}>
        <Text style={styles.cancel}>Cancelar</Text>
      </Pressable>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  // Fondo de la pantalla y ancho completo: se ve igual en el POS, Pedidos y Productos.
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, backgroundColor: SCREEN_BACKGROUND },
  field: { flex: 1, height: 44, borderRadius: BUTTON_RADIUS, backgroundColor: CONTROL_FILL, paddingLeft: 14, paddingRight: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  // 17 pt con el tracking del campo de búsqueda de iOS (−0.41): sin él, texto y placeholder se ven
  // más abiertos que el resto de la app. En Android, sin relleno de fuente para que quede centrado.
  input: { flex: 1, height: 44, fontSize: 17, color: '#000', padding: 0,
    ...Platform.select({ ios: { letterSpacing: -0.41 }, android: { includeFontPadding: false, textAlignVertical: 'center' } }) },
  clear: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#A1A1A6', alignItems: 'center', justifyContent: 'center' },
  cancel: { fontSize: 15, fontWeight: '600', color: '#111' },
});
