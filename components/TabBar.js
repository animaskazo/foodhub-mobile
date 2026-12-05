import { ACCENT_BLUE } from '../lib/colors';
import { BUTTON_RADIUS, BUTTON_PRIMARY } from '../lib/buttonTheme';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Animated,
  AccessibilityInfo,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import usePosDraft from '../hooks/usePosDraft';
import { ShoppingCart } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Espacio libre que las pantallas deben dejar abajo para que el
// contenido nunca quede oculto tras la barra flotante.
export const TAB_BAR_CLEARANCE = 96;
const FOOTER_HEIGHT = 54;

function TabButton({ tab: { id, label, Icon }, selected, reduceMotion, onChange, badge = 0 }) {
  const [focus] = useState(() => new Animated.Value(selected ? 1 : 0));
  useEffect(() => {
    if (reduceMotion) {
      focus.stopAnimation();
      focus.setValue(selected ? 1 : 0);
      return;
    }
    const transition = Animated.timing(focus, {
      toValue: selected ? 1 : 0,
      duration: 150,
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    });
    transition.start();
    return () => transition.stop();
  }, [selected, reduceMotion, focus]);

  return <Pressable
    onPress={() => {
      if (selected) return;
      Haptics.selectionAsync().catch(() => {});
      onChange(id);
    }}
    hitSlop={12}
    delayPressIn={0}
    accessibilityRole="tab"
    accessibilityState={{ selected }}
    accessibilityLabel={badge > 0 ? `${label}, venta en curso con ${badge} productos` : label}
    style={({ pressed }) => [styles.cell, pressed && styles.cellPressed]}>
    <Animated.View pointerEvents="none" style={[styles.pill, { opacity: focus }]} />
    <View pointerEvents="none" style={styles.icon}>
      <Icon size={21} color={selected ? '#fff' : '#000'} strokeWidth={selected ? 2.4 : 2} />
      {badge > 0 && <View style={styles.tabBadge}><Text style={styles.tabBadgeText}>{badge > 99 ? '99+' : badge}</Text></View>}
    </View>
    <Text numberOfLines={1} style={[styles.tabLabel, { color: selected ? '#fff' : '#000' }]}>{label}</Text>
  </Pressable>;
}

export default function TabBar({ tabs, active, onChange }) {
  const insets = useSafeAreaInsets();
  const draft = usePosDraft();
  const draftCount = Object.values(draft.cart).reduce((sum, line) => sum + line.qty, 0);
  const [reduceMotion, setReduceMotion] = useState(null);
  // Con una pestaña "Vender" (vendedor), el botón flotante del POS sobra: la venta en curso se marca en la pestaña.
  const sellTab = tabs.some(tab => tab.id === 'sell');

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (mounted) setReduceMotion(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);

  return (
    <View
      style={[styles.wrap, { bottom: Math.max(insets.bottom, 0) + 2 }]}
      pointerEvents="box-none"
    >
      <View style={[styles.bar, sellTab && styles.barFull]}>
          <View style={styles.row}>
          {tabs.map(tab => <TabButton key={tab.id} tab={tab} selected={tab.id === active}
            reduceMotion={reduceMotion !== false} onChange={onChange} badge={tab.id === 'sell' ? draftCount : 0} />)}
        </View>
      </View>
      {!sellTab && <><View style={styles.posWrap}>
      <Pressable accessibilityRole="button" accessibilityLabel={draftCount ? `Continuar venta, ${draftCount} productos` : 'Abrir punto de venta'}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          router.navigate('/pos');
        }}
        style={({ pressed }) => [styles.posButton, pressed && { opacity: 0.7 }]}>
        <ShoppingCart size={21} color="#fff" strokeWidth={2} />
        {draftCount > 0 && <View style={styles.draftBadge}><Text style={styles.draftCount}>{draftCount > 99 ? '99+' : draftCount}</Text></View>}
      </Pressable>
      </View>
      {draftCount > 0 && <View pointerEvents="none" style={styles.draftCaption}><Text style={styles.draftCaptionText}>Continuar venta</Text></View>}</>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: FOOTER_HEIGHT,
  },
  draftBadge: { position: 'absolute', top: -3, right: -3, backgroundColor: '#fff', borderWidth: 2, borderColor: ACCENT_BLUE, borderRadius: 12, minWidth: 24, height: 24, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  tabBadge: { position: 'absolute', top: -6, right: -12, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: ACCENT_BLUE, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  tabBadgeText: { color: '#fff', fontSize: 10, fontWeight: '700', fontVariant: ['tabular-nums'] },
  barFull: { right: 0 },
  draftCount: { color: ACCENT_BLUE, fontSize: 11, fontWeight: '700' },
  draftCaption: { position: 'absolute', right: 0, bottom: 64, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5E5EA' },
  draftCaptionText: { fontSize: 12, fontWeight: '600', color: '#111' },
  posWrap: { position: 'absolute', top: 0, right: 0, width: FOOTER_HEIGHT, height: FOOTER_HEIGHT },
  posButton: { borderRadius: BUTTON_RADIUS,
    width: FOOTER_HEIGHT, height: FOOTER_HEIGHT,  backgroundColor: ACCENT_BLUE, borderWidth: 1, borderColor: ACCENT_BLUE,
    alignItems: 'center', justifyContent: 'center',
  },
  bar: { position: 'absolute', top: 0, left: 0, right: FOOTER_HEIGHT + 12, height: FOOTER_HEIGHT, backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: '#D8D8D8' },
  row: {
    flex: 1,
    flexDirection: 'row',
    padding: 4,
  },
  // Capa sólida para el color: el acento va en sólido, no en translúcido (§12).
  pill: { borderRadius: BUTTON_RADIUS,
    position: 'absolute',
    left: 4,
    right: 4,
    top: 0,
    bottom: 0,
    backgroundColor: BUTTON_PRIMARY,

  },
  cell: { borderRadius: BUTTON_RADIUS,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingVertical: 3,

  },
  tabLabel: { fontSize: 10, lineHeight: 12, fontWeight: '500', marginTop: 2 },
  icon: { width: 21, height: 21, alignItems: 'center', justifyContent: 'center' },
  // Feedback instantáneo al presionar, commit al soltar (§1, §10).
  cellPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.7,
  },
});
