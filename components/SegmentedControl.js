import React, { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { CONTROL_FILL } from '../lib/surfaces';

/**
 * Control segmentado al estilo iOS: el segmento activo (blanco) se desliza con un resorte
 * críticamente amortiguado y responde al tocar (press-in). Con reducir movimiento, salta.
 */
export default function SegmentedControl({ options, value, onChange, reduceMotion, fill = CONTROL_FILL, style, haptic = true }) {
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex(option => option.key === value));
  const [offset] = useState(() => new Animated.Value(index));
  useEffect(() => {
    if (reduceMotion) offset.setValue(index);
    else Animated.spring(offset, { toValue: index, useNativeDriver: true, stiffness: 420, damping: 41, mass: 1 }).start();
  }, [index, offset, reduceMotion]);
  const segment = width / options.length;
  return <View style={[s.track, { backgroundColor: fill }, style]} accessibilityRole="tablist"
    onLayout={event => setWidth(event.nativeEvent.layout.width - 4)}>
    {width > 0 && <Animated.View pointerEvents="none" style={[s.thumb, { width: segment, transform: [{ translateX: Animated.multiply(offset, segment) }] }]} />}
    {options.map(option => {
      const selected = option.key === value;
      return <Pressable key={option.key} style={s.segment} hitSlop={{ top: 4, bottom: 4 }}
        accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={option.label}
        onPressIn={() => {
          if (selected) return;
          if (haptic) Haptics.selectionAsync().catch(() => {});
          onChange(option.key);
        }}>
        <Text style={[s.text, selected && s.textOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.3}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const s = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: 12, padding: 2 },
  thumb: {
    position: 'absolute', top: 2, bottom: 2, left: 2, backgroundColor: '#fff', borderRadius: 10,
    shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  text: { color: '#6E6E73', fontSize: 14, fontWeight: '500', letterSpacing: -0.1 },
  textOn: { color: '#000', fontWeight: '600' },
});
