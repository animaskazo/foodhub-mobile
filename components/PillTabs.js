import React from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { BUTTON_RADIUS } from '../lib/buttonTheme';

// Píldora de pestaña de un carrusel (categorías del POS, secciones de un negocio).
// El negro y el texto blanco siguen al dedo: su intensidad sale directo de la
// posición del carrusel (hilo nativo), así que al deslizar entre páginas una se
// apaga mientras la otra se enciende, sin esperar a soltar.
export function TabPill({ id, name, selected, onPress, a11yLabel, onMeasure, index, scrollX, width }) {
  const progress = width > 0 ? scrollX.interpolate({
    inputRange: [(index - 1) * width, index * width, (index + 1) * width],
    outputRange: [0, 1, 0],
    extrapolate: 'clamp',
  }) : (selected ? 1 : 0);
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={a11yLabel || name}
      onLayout={(e) => onMeasure?.(id, e.nativeEvent.layout)}
      style={pillStyles.tab}
    >
      <Animated.View pointerEvents="none" style={[pillStyles.tabFill, { opacity: progress }]} />
      <Text style={pillStyles.tabText} numberOfLines={1}>{name}</Text>
      <Animated.View pointerEvents="none" style={[pillStyles.tabLabelOn, { opacity: progress }]}>
        <Text style={[pillStyles.tabText, pillStyles.tabTextOn]} numberOfLines={1}>{name}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

// Centra la píldora activa en la tira (x de destino para scrollTo).
export function centeredTabOffset(layout, stripWidth) {
  if (!layout || !stripWidth) return null;
  return Math.max(0, layout.x + layout.width / 2 - stripWidth / 2);
}

// Píldoras de 40pt con feedback instantáneo al tocar (§1).
export const pillStyles = StyleSheet.create({
  tabsScroll: { height: 48, marginTop: 12, flexGrow: 0, flexShrink: 0 },
  tabs: { paddingHorizontal: 16, alignItems: 'center', gap: 8 },
  tab: { borderRadius: BUTTON_RADIUS,
    height: 40,
    flexShrink: 0,
    maxWidth: 240,
    paddingHorizontal: 16,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: { fontSize: 14, fontWeight: '600', color: '#000' },
  tabTextOn: { color: '#fff' },
  // Posición absoluta explícita: StyleSheet.absoluteFillObject ya no existe en esta versión de RN.
  tabFill: { position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderRadius: BUTTON_RADIUS, backgroundColor: '#000' },
  tabLabelOn: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
});
