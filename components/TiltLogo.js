import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Platform, Pressable } from 'react-native';
import { DeviceMotion } from 'expo-sensors';
import { createLogoMotionController, LOGO_TILT } from '../lib/logoMotion';

export default function TiltLogo({ children, active = true, accessibilityLabel = 'Logo del negocio' }) {
  const [tiltX] = useState(() => new Animated.Value(0));
  const [tiltY] = useState(() => new Animated.Value(0));
  const [reduceMotion, setReduceMotion] = useState(true);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const [permission, setPermission] = useState('undetermined');
  const [motion] = useState(() => createLogoMotionController(DeviceMotion, ({ x, y }) => { tiltX.setValue(x); tiltY.setValue(y); }));
  const mounted = useRef(false);
  const requesting = useRef(false);
  const enabled = active && foreground && !reduceMotion && Platform.OS !== 'web';

  useEffect(() => {
    mounted.current = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted.current) setReduceMotion(value); });
    const accessibility = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const app = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => { mounted.current = false; accessibility.remove(); app.remove(); motion.stop(); };
  }, [motion]);

  useEffect(() => {
    if (!enabled) { motion.stop(); return; }
    let current = true;
    // Checking a previous grant never opens a permission prompt on launch.
    motion.start().then(status => { if (current && status !== 'cancelled') setPermission(status); });
    return () => { current = false; motion.stop(); };
  }, [enabled, motion]);

  const activate = async () => {
    if (!enabled || requesting.current) return;
    requesting.current = true;
    try {
      const status = await motion.start({ askPermission: true });
      if (mounted.current && status !== 'cancelled') setPermission(status);
    } finally { requesting.current = false; }
  };

  return <Pressable onPress={activate} disabled={!enabled || permission === 'unavailable'} hitSlop={8}
    accessibilityRole={enabled ? 'button' : 'image'} accessibilityLabel={accessibilityLabel}
    accessibilityHint={enabled ? permission === 'granted' ? 'Inclina el teléfono para mover el logo. Toca para centrarlo.' : 'Toca para activar el movimiento del logo con el teléfono.' : undefined}
    style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Animated.View collapsable={false} pointerEvents="none" style={{ transform: [
      { perspective: 400 },
      { rotateX: tiltX.interpolate({ inputRange: [-LOGO_TILT.maxX, LOGO_TILT.maxX], outputRange: [`-${LOGO_TILT.maxX}deg`, `${LOGO_TILT.maxX}deg`], extrapolate: 'clamp' }) },
      { rotateY: tiltY.interpolate({ inputRange: [-LOGO_TILT.maxY, LOGO_TILT.maxY], outputRange: [`-${LOGO_TILT.maxY}deg`, `${LOGO_TILT.maxY}deg`], extrapolate: 'clamp' }) },
      { translateX: Animated.multiply(tiltY, 0.5) },
      { translateY: Animated.multiply(tiltX, 0.4) },
    ] }}>{children}</Animated.View>
  </Pressable>;
}
