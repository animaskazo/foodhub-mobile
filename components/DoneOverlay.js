import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Check } from 'lucide-react-native';
import { useReduceMotion } from './PinPad';

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };

// Confirmación a pantalla completa: desenfoca el contenido y muestra un check con
// un resorte corto (§13). Bloquea toques mientras se ve y avisa al terminar.
export default function DoneOverlay({ visible, label = 'Guardado', onDone, hold = 750, color = '#000', intensity = 40 }) {
  const reduceMotion = useReduceMotion();
  const [fade] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(0.6));

  useEffect(() => {
    if (!visible) return undefined;
    AccessibilityInfo.announceForAccessibility(label);
    fade.setValue(0);
    pop.setValue(reduceMotion ? 1 : 0.6);
    const show = Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: reduceMotion ? 120 : 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      reduceMotion ? Animated.delay(0) : Animated.spring(pop, { toValue: 1, stiffness: 380, damping: 22, mass: 1, useNativeDriver: true }),
    ]);
    show.start();
    const timer = setTimeout(() => onDone?.(), hold + 180);
    return () => { clearTimeout(timer); show.stop(); };
  }, [visible, fade, pop, reduceMotion, label, hold, onDone]);

  if (!visible) return null;
  return <Animated.View style={[FILL, { opacity: fade }]} pointerEvents="auto" accessibilityViewIsModal>
    <BlurView intensity={intensity} tint="light" style={FILL} />
    <View style={[FILL, s.center]}>
      <Animated.View style={[s.badge, { backgroundColor: color, shadowColor: color, transform: [{ scale: pop }] }]}>
        <Check size={44} color="#fff" strokeWidth={3} />
      </Animated.View>
      <Text style={s.label}>{label}</Text>
    </View>
  </Animated.View>;
}

const s = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255, 255, 255, 0.35)' },
  badge: { width: 88, height: 88, borderRadius: 44, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 10 } },
  label: { marginTop: 16, fontSize: 20, lineHeight: 25, fontWeight: '600', letterSpacing: -0.3, color: '#000' },
});
