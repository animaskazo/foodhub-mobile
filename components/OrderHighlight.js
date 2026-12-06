import React, { createContext, useContext, useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { ACCENT_BLUE } from '../lib/colors';

// Curva ease-out fuerte para UI (animate-expo); nunca ease-in.
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const HIGHLIGHT_MS = 3000;
const ENTER_WINDOW_MS = 600;
const LABELS = { new: 'Nuevo', updated: 'Actualizado' };
const HighlightContext = createContext(null);

// Etiqueta «Nuevo»/«Actualizado» dentro de la card, junto al número de pedido (dentro
// de sus bordes: la lista con scroll recorta lo que sobresale). Se apaga con el tinte.
export function HighlightBadge() {
  const highlight = useContext(HighlightContext);
  if (!highlight) return null;
  return <Animated.View style={[styles.badge, { opacity: highlight.opacity }]}
    accessible accessibilityLabel={highlight.kind === 'new' ? 'Pedido nuevo' : 'Pedido actualizado'}>
    <View style={styles.dot} />
    <Text style={styles.badgeText} maxFontSizeMultiplier={1.4} numberOfLines={1}>{LABELS[highlight.kind] || LABELS.updated}</Text>
  </Animated.View>;
}

/**
 * Marca una card que cambió por Realtime (pedido nuevo o cambio de estado hecho en
 * otro dispositivo): tinte azul y etiqueta que se desvanecen en ~3 s, para notarlo
 * aunque no estuvieras mirando. Un pedido nuevo además entra (250 ms, desde el lado
 * de la lista donde aparecen los nuevos,
 * ease-out). Todo con el driver nativo (transform y opacity).
 *
 * La lista es virtualizada: si la card se vuelve a montar al hacer scroll, solo
 * repite la entrada si ocurrió hace menos de 600 ms, y el tinte sigue desde donde iba.
 * Con Reducir movimiento: sin desplazamiento ni escala, solo el tinte (el color
 * es lo que avisa del cambio).
 */
export default function OrderHighlight({ kind, at, reduceMotion, from = 'top', children }) {
  const age = at ? Date.now() - at : Infinity;
  const enters = kind === 'new' && age < ENTER_WINDOW_MS && !reduceMotion;
  const enter = useRef(new Animated.Value(enters ? 0 : 1)).current;
  const tint = useRef(new Animated.Value(age < HIGHLIGHT_MS ? 1 : 0)).current;

  useEffect(() => {
    if (!at) return undefined;
    const elapsed = Date.now() - at;
    const animations = [];
    if (kind === 'new' && elapsed < ENTER_WINDOW_MS && !reduceMotion) {
      enter.setValue(0);
      animations.push(Animated.timing(enter, { toValue: 1, duration: 250, easing: EASE_OUT, useNativeDriver: true }));
    } else {
      enter.setValue(1);
    }
    const remaining = HIGHLIGHT_MS - elapsed;
    if (remaining > 0) {
      // Visible fijo hasta 1,8 s; luego se apaga en el tiempo que quede (máx. 1,2 s).
      const hold = Math.max(0, remaining - 1200);
      tint.setValue(1);
      animations.push(Animated.sequence([
        Animated.delay(hold),
        Animated.timing(tint, { toValue: 0, duration: Math.min(1200, remaining), easing: EASE_OUT, useNativeDriver: true }),
      ]));
    } else {
      tint.setValue(0);
    }
    const running = Animated.parallel(animations);
    running.start();
    return () => running.stop();
  }, [at, kind, reduceMotion, enter, tint]);

  if (!at) return children;
  const motion = enters || kind === 'new' ? {
    opacity: enter,
    transform: reduceMotion ? [] : [
      { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [from === 'bottom' ? 12 : -12, 0] }) },
      { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
    ],
  } : null;

  return <HighlightContext.Provider value={{ kind, opacity: tint }}>
    <Animated.View style={motion}>
      {children}
      <Animated.View pointerEvents="none" style={[styles.tint, { opacity: tint }]} />
    </Animated.View>
  </HighlightContext.Provider>;
}

const styles = StyleSheet.create({
  // Misma geometría que la card (radio 16, margen inferior 16).
  tint: { ...StyleSheet.absoluteFill, bottom: 16, borderRadius: 16, backgroundColor: 'rgba(6,73,217,0.07)', borderWidth: 1.5, borderColor: 'rgba(6,73,217,0.45)' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, minHeight: 22, borderRadius: 11, backgroundColor: ACCENT_BLUE, flexShrink: 0 },
  dot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#fff' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
});
