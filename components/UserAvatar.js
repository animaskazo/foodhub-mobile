import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Image from './SkeletonImage';

// Foto de perfil o, si no hay, la inicial del nombre.
export default function UserAvatar({ url, name, size = 30, style }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (url) return <Image source={{ uri: url }} style={[styles.base, box, style]} accessibilityIgnoresInvertColors />;
  return <View style={[styles.base, styles.fallback, box, style]}>
    <Text style={[styles.initial, { fontSize: Math.round(size * 0.44) }]}>{(name || '?').trim().charAt(0).toUpperCase()}</Text>
  </View>;
}

const styles = StyleSheet.create({
  base: { backgroundColor: '#E3E3E0', overflow: 'hidden' },
  fallback: { alignItems: 'center', justifyContent: 'center' },
  initial: { fontWeight: '600', color: '#292929' },
});
