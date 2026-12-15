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
// contenido nunca quede oculto tras la barra flotante (y el botón del POS encima).
export const TAB_BAR_CLEARANCE = 108;
const FOOTER_HEIGHT = 54; // botón del POS
const BAR_HEIGHT = 66; // barra de pestañas: cápsula con aire para íconos y nombres
const POS_GAP = 12; // separación entre la barra y el botón del POS que flota sobre ella
// Alto extra que ocupa el POS cuando flota sobre la barra (pantallas con pestañas).
export const FLOATING_POS_CLEARANCE = FOOTER_HEIGHT + POS_GAP;

function TabButton({ tab: { id, label, Icon }, selected, reduceMotion, onChange }) {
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
    accessibilityLabel={label}
    style={({ pressed }) => [styles.cell, pressed && styles.cellPressed]}>
    <Animated.View pointerEvents="none" style={[styles.pill, { opacity: focus }]} />
    <View pointerEvents="none" style={styles.icon}>
      <Icon size={22} color={selected ? '#fff' : '#3A3A3C'} strokeWidth={selected ? 2.2 : 1.8} />
    </View>
    <Text numberOfLines={1} style={[styles.tabLabel, { color: selected ? '#fff' : '#3A3A3C' }, selected && styles.tabLabelSelected]}>{label}</Text>
  </Pressable>;
}

export default function TabBar({ tabs, active, onChange }) {
  const insets = useSafeAreaInsets();
  const draft = usePosDraft();
  const draftCount = Object.values(draft.cart).reduce((sum, line) => sum + line.qty, 0);
  const [reduceMotion, setReduceMotion] = useState(null);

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
      {/* Con una sola sección (vendedor) no hay a dónde cambiar: solo queda el botón del POS. */}
      {tabs.length > 1 && <View style={styles.bar}>
          <View style={styles.row}>
          {tabs.map(tab => <TabButton key={tab.id} tab={tab} selected={tab.id === active}
            reduceMotion={reduceMotion !== false} onChange={onChange} />)}
        </View>
      </View>}
      {/* El POS flota sobre la barra, en la esquina derecha; sin barra (vendedor) queda en su lugar. */}
      <View style={[styles.posWrap, tabs.length > 1 ? styles.posAbove : styles.posAlone]}>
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
      {draftCount > 0 && <View pointerEvents="none" style={[styles.draftCaption, tabs.length > 1 && styles.draftCaptionAbove]}><Text style={styles.draftCaptionText}>Continuar venta</Text></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    height: BAR_HEIGHT,
  },
  draftBadge: { position: 'absolute', top: -3, right: -3, backgroundColor: '#fff', borderWidth: 2, borderColor: ACCENT_BLUE, borderRadius: 12, minWidth: 24, height: 24, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  draftCount: { color: ACCENT_BLUE, fontSize: 11, fontWeight: '700' },
  draftCaption: { position: 'absolute', right: 0, bottom: 64, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5E5EA' },
  draftCaptionText: { fontSize: 12, fontWeight: '600', color: '#111' },
  posWrap: { position: 'absolute', top: 0, right: 0, width: FOOTER_HEIGHT, height: FOOTER_HEIGHT },
  posAbove: { top: -(FOOTER_HEIGHT + POS_GAP) },
  posAlone: { top: BAR_HEIGHT - FOOTER_HEIGHT },
  draftCaptionAbove: { bottom: undefined, top: -(FOOTER_HEIGHT + POS_GAP) + 12, right: FOOTER_HEIGHT + 10 },
  posButton: { borderRadius: BUTTON_RADIUS,
    width: FOOTER_HEIGHT, height: FOOTER_HEIGHT,  backgroundColor: ACCENT_BLUE, borderWidth: 1, borderColor: ACCENT_BLUE,
    alignItems: 'center', justifyContent: 'center',
    // Sombra suave: al flotar sobre el contenido necesita separarse del fondo.
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, height: BAR_HEIGHT, backgroundColor: '#fff', borderRadius: BAR_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#DCDCDC',
    // Sombra suave en lugar de un borde marcado: la barra flota sin pesar.
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 4 } },
  row: {
    flex: 1,
    flexDirection: 'row',
    padding: 6,
    gap: 2,
  },
  // Capa sólida para el color: el acento va en sólido, no en translúcido (§12).
  pill: { borderRadius: BUTTON_RADIUS,
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: BUTTON_PRIMARY,

  },
  cell: { borderRadius: BUTTON_RADIUS,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingVertical: 6,
    paddingHorizontal: 2,

  },
  tabLabel: { fontSize: 11, lineHeight: 13, fontWeight: '500', marginTop: 4, letterSpacing: 0.1 },
  tabLabelSelected: { fontWeight: '600' },
  icon: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  // Feedback instantáneo al presionar, commit al soltar (§1, §10).
  cellPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.7,
  },
});
