import { ACCENT_BLUE } from '../lib/colors';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
} from 'react-native';
import { router } from 'expo-router';
import usePosDraft from '../hooks/usePosDraft';
import PosIcon from './PosIcon';
import { PLATFORM_TAB, isSuperAdminCached } from './MainTabs';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Espacio libre que las pantallas deben dejar abajo para que el
// contenido nunca quede oculto tras la barra flotante (y el botón del POS encima).
export const TAB_BAR_CLEARANCE = 108;
const FOOTER_HEIGHT = 54; // botón del POS
// Activa en negro, el resto en gris (como las barras de iOS).
const ACTIVE = '#000';
const INACTIVE = '#8E8E93';
const BAR_HEIGHT = 66; // barra de pestañas: cápsula con aire para íconos y nombres
// Borde superior de la barra, medido desde abajo de la pantalla (sin el área segura).
export const TAB_BAR_TOP = BAR_HEIGHT + 2;
const POS_GAP = 12;
const PLATFORM_HEIGHT = 48; // botón de Negocios (super-admin) sobre el POS
const POS_INSET = 12; // el POS se corre un poco hacia adentro desde el borde derecho // separación entre la barra y el botón del POS que flota sobre ella
// Alto extra que ocupa el POS cuando flota sobre la barra (pantallas con pestañas).
export const FLOATING_POS_CLEARANCE = FOOTER_HEIGHT + POS_GAP;

function TabButton({ tab: { id, label, Icon }, selected, onChange }) {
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
    <View pointerEvents="none" style={styles.icon}>
      <Icon size={22} color={selected ? ACTIVE : INACTIVE} strokeWidth={selected ? 2.3 : 1.8} />
    </View>
    <Text numberOfLines={1} style={[styles.tabLabel, { color: selected ? ACTIVE : INACTIVE }, selected && styles.tabLabelSelected]}>{label}</Text>
  </Pressable>;
}

export default function TabBar({ tabs, active, onChange, superAdmin, pos = true }) {
  const insets = useSafeAreaInsets();
  // Negocios (solo super-admin) flota sobre el POS para llegar rápido sin ocupar una pestaña.
  const platform = tabs.length > 1 && (superAdmin ?? isSuperAdminCached());
  const platformActive = active === PLATFORM_TAB.id;
  const draft = usePosDraft();
  const draftCount = Object.values(draft.cart).reduce((sum, line) => sum + line.qty, 0);

  return (
    <View
      style={[styles.wrap, { bottom: Math.max(insets.bottom, 0) + 2 }]}
      pointerEvents="box-none"
    >
      {/* Con una sola sección (vendedor) no hay a dónde cambiar: solo queda el botón del POS. */}
      {tabs.length > 1 && <View style={styles.bar}>
          <View style={styles.row}>
          {tabs.map(tab => <TabButton key={tab.id} tab={tab} selected={tab.id === active}
            onChange={onChange} />)}
        </View>
      </View>}
      {/* El POS flota sobre la barra, en la esquina derecha; sin barra (vendedor) queda en su lugar. */}
      {/* Sin POS (repartidor): solo la barra de pestañas. */}
      {pos && <View style={[styles.posWrap, tabs.length > 1 ? styles.posAbove : styles.posAlone]}>
      <Pressable accessibilityRole="button" accessibilityLabel={draftCount ? `Continuar venta, ${draftCount} productos` : 'Abrir punto de venta'}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          router.navigate('/pos');
        }}
        style={({ pressed }) => [styles.posButton, pressed && { opacity: 0.7 }]}>
        <PosIcon size={21} color="#fff" strokeWidth={1.8} />
        <Text style={styles.posLabel} allowFontScaling={false}>POS</Text>
        {draftCount > 0 && <View style={styles.draftBadge}><Text style={styles.draftCount}>{draftCount > 99 ? '99+' : draftCount}</Text></View>}
      </Pressable>
      </View>}
      {platform && <View style={[styles.posWrap, styles.platformAbove]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Negocios" accessibilityState={{ selected: platformActive }}
          onPress={() => {
            if (platformActive) return;
            Haptics.selectionAsync().catch(() => {});
            onChange(PLATFORM_TAB.id);
          }}
          style={({ pressed }) => [styles.platformButton, platformActive && styles.platformButtonActive, pressed && { opacity: 0.7 }]}>
          <PLATFORM_TAB.Icon size={20} color={platformActive ? '#fff' : '#000'} strokeWidth={1.9} />
        </Pressable>
      </View>}
      {pos && draftCount > 0 && <View pointerEvents="none" style={[styles.draftCaption, tabs.length > 1 && styles.draftCaptionAbove]}><Text style={styles.draftCaptionText}>Continuar venta</Text></View>}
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
  posLabel: { fontSize: 9, lineHeight: 11, fontWeight: '700', color: '#fff', letterSpacing: 0.6, marginTop: 1 },
  posWrap: { position: 'absolute', top: 0, right: POS_INSET, width: FOOTER_HEIGHT, height: FOOTER_HEIGHT },
  posAbove: { top: -(FOOTER_HEIGHT + POS_GAP) },
  // Negocios: un escalón sobre el POS, mismo ancho y un poco más bajo para no competir con él.
  platformAbove: { top: -(FOOTER_HEIGHT + POS_GAP) * 2 + 6, height: PLATFORM_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  platformButton: { width: PLATFORM_HEIGHT, height: PLATFORM_HEIGHT, borderRadius: PLATFORM_HEIGHT / 2, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#DCDCDC',
    shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  platformButtonActive: { backgroundColor: '#000', borderColor: '#000' },
  posAlone: { top: BAR_HEIGHT - FOOTER_HEIGHT },
  draftCaptionAbove: { bottom: undefined, top: -(FOOTER_HEIGHT + POS_GAP) + 12, right: POS_INSET + FOOTER_HEIGHT + 10 },
  posButton: { borderRadius: BUTTON_RADIUS,
    width: FOOTER_HEIGHT, height: FOOTER_HEIGHT,  backgroundColor: ACCENT_BLUE, borderWidth: 1, borderColor: ACCENT_BLUE,
    alignItems: 'center', justifyContent: 'center',
    // Sombra suave: al flotar sobre el contenido necesita separarse del fondo.
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 },
  },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, height: BAR_HEIGHT, backgroundColor: '#fff', borderRadius: BAR_HEIGHT / 2,
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#DCDCDC',
    // Sombra suave en lugar de un borde marcado: la barra flota sin pesar.
    shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 24, shadowOffset: { width: 0, height: 8 } },
  row: {
    flex: 1,
    flexDirection: 'row',
    padding: 6,
    gap: 2,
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
