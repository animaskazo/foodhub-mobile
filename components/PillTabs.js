import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import { pageAtOffset } from '../lib/posCatalog';
import { useReduceMotion } from './PinPad';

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

/**
 * Carrusel de páginas con píldoras arriba, con la interacción del POS: la píldora sigue
 * al dedo (hilo nativo), una página vecina se desliza, un salto lejano se funde y la
 * activa queda centrada en la tira. keys: claves de las páginas en orden.
 * select(key) devuelve false si la página ya estaba activa (p. ej. para volver arriba).
 */
export function usePillPager({ keys, active, onChange, width }) {
  const pagerRef = useRef(null);
  const stripRef = useRef(null);
  const layouts = useRef({});
  const stripWidth = useRef(0);
  const settled = useRef(Math.max(keys.indexOf(active), 0));
  const requested = useRef(null);
  const reduceMotion = useReduceMotion();
  const [scrollX] = useState(() => new Animated.Value(0));
  const [opacity] = useState(() => new Animated.Value(1));
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true }), [scrollX]);
  const scrollTo = (index, animated) => pagerRef.current?.scrollTo({ x: index * width, animated });

  const select = key => {
    const index = Math.max(keys.indexOf(key), 0);
    if (key === active && index === settled.current) return false;
    requested.current = index;
    onChange(key);
    const adjacent = Math.abs(index - settled.current) === 1;
    if (adjacent || index === settled.current) { scrollTo(index, adjacent); return true; }
    settled.current = index;
    if (reduceMotion) { scrollTo(index, false); return true; }
    opacity.stopAnimation();
    Animated.timing(opacity, { toValue: 0, duration: 80, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => {
      scrollTo(index, false);
      Animated.timing(opacity, { toValue: 1, duration: 160, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }).start();
    });
    return true;
  };

  const onMomentumScrollEnd = event => {
    const index = pageAtOffset(event.nativeEvent.contentOffset.x, width, keys.length);
    if (requested.current != null && index !== requested.current) return;
    requested.current = null;
    settled.current = index;
    if (keys[index] !== active) onChange(keys[index]);
  };

  useEffect(() => {
    const target = centeredTabOffset(layouts.current[active], stripWidth.current);
    if (target != null) stripRef.current?.scrollTo({ x: target, animated: true });
  }, [active]);

  return {
    scrollX, opacity, width,
    pagerProps: { ref: pagerRef, horizontal: true, pagingEnabled: true, directionalLockEnabled: true, decelerationRate: 'fast', disableIntervalMomentum: true,
      showsHorizontalScrollIndicator: false, scrollEventThrottle: 16, onScroll, onMomentumScrollEnd,
      onScrollBeginDrag: () => { requested.current = null; } },
    stripProps: { ref: stripRef, onLayout: event => { stripWidth.current = event.nativeEvent.layout.width; } },
    measure: (key, layout) => { layouts.current[key] = layout; },
    select,
  };
}

// Tira de píldoras para usePillPager. items: [{ key, label }].
export function PillTabStrip({ items, active, pager, style }) {
  return <ScrollView {...pager.stripProps} horizontal showsHorizontalScrollIndicator={false} style={[pillStyles.tabsScroll, style]}
    contentContainerStyle={pillStyles.tabs} accessibilityRole="tablist">
    {items.map((item, index) => <TabPill key={item.key} id={item.key} name={item.label} index={index}
      scrollX={pager.scrollX} width={pager.width} selected={active === item.key} onPress={() => pager.select(item.key)}
      onMeasure={pager.measure} />)}
  </ScrollView>;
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
