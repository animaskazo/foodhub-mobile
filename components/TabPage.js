import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReduceMotion } from './PinPad';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const SHIFT = 12;

// Página de la barra inferior. Siempre montada (no refetchea al volver); al activarse
// aparece con un fundido y un desplazamiento corto hacia el lado de la pestaña elegida
// (direction 1 = viene de la derecha, -1 = de la izquierda). La que se va solo se desvanece.
// Todo en el hilo nativo; con "Reducir movimiento" es solo un fundido.
export default function TabPage({ active, direction = 1, safeTop = false, children }) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(active ? 1 : 0));
  const [shift] = useState(() => new Animated.Value(0));
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    opacity.stopAnimation(); shift.stopAnimation();
    if (active) {
      shift.setValue(reduceMotion ? 0 : SHIFT * direction);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: reduceMotion ? 150 : 220, easing: EASE_OUT, useNativeDriver: true }),
        Animated.timing(shift, { toValue: 0, duration: 220, easing: EASE_OUT, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.timing(opacity, { toValue: 0, duration: 150, easing: EASE_OUT, useNativeDriver: true }).start();
    }
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Animated.View pointerEvents={active ? 'auto' : 'none'}
    accessibilityElementsHidden={!active} importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    style={[StyleSheet.absoluteFill, safeTop && { paddingTop: insets.top }, { zIndex: active ? 1 : 0, opacity, transform: [{ translateX: shift }] }]}>
    {children}
  </Animated.View>;
}
