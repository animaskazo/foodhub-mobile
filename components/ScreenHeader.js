import { BUTTON_RADIUS } from '../lib/buttonTheme';
import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { ChevronDown, ChevronLeft, X } from 'lucide-react-native';

// Equal side slots keep the title centered independently of the available actions.
export default function ScreenHeader({ title, titleIcon, subtitle, onTitlePress, titleAccessibilityLabel, action, actionWidth = 44, leading, onBack, onClose, backDisabled = false, closeDisabled = false, style, trailing, variant = 'navigation' }) {
  const sheet = variant === 'sheet' || !!onClose;
  return <View style={[styles.header, style]}>
    <View style={[styles.titleRow, sheet && styles.sheetRow]}>
      {(!sheet || onBack) && <View style={[styles.side, { width: actionWidth }, actionWidth > 44 && { alignItems: 'flex-start' }, sheet && styles.sheetBackSide]}>
        {leading || (onBack && <Pressable onPress={onBack} disabled={backDisabled} accessibilityRole="button" accessibilityLabel="Volver"
          accessibilityState={{ disabled: backDisabled }} style={({ pressed }) => [styles.iconButton, sheet && styles.sheetBack, pressed && styles.pressed]}>
          <ChevronLeft size={sheet ? 25 : 21} color="#737373" />
        </Pressable>)}
      </View>}
      {onTitlePress
        // Título que cambia el contexto (patrón de iOS): flecha visible y subtítulo opcional.
        ? <Pressable onPress={onTitlePress} hitSlop={6} accessibilityRole="button" accessibilityLabel={titleAccessibilityLabel}
            style={({ pressed }) => [styles.titleButton, pressed && styles.pressed]}>
            <View style={styles.titleLine}>
              {titleIcon}
              <Text style={[styles.title, styles.titleFlexible]} numberOfLines={1}>{title}</Text>
              <ChevronDown size={16} color="#737373" strokeWidth={2.5} />
            </View>
            {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
          </Pressable>
        : <Text accessibilityRole="header" style={[styles.title, sheet && styles.sheetTitle]} numberOfLines={sheet ? 2 : 1}>{title}</Text>}
      {trailing}
      {(!sheet || action || onClose) && <View style={[styles.side, { width: actionWidth }, actionWidth > 44 && { alignItems: 'flex-end' }, sheet && styles.sheetSide]}>
        {action || (onClose && <Pressable onPress={onClose} disabled={closeDisabled} accessibilityRole="button" accessibilityLabel="Cerrar"
          accessibilityState={{ disabled: closeDisabled }} style={({ pressed }) => [styles.iconButton, sheet && styles.sheetClose, pressed && styles.pressed]}>
          <X size={sheet ? 23 : 20} color="#737373" />
        </Pressable>)}
      </View>}
    </View>
  </View>;
}
const styles = StyleSheet.create({
  header: { backgroundColor: '#fff', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#D8D8D8', marginBottom: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 44 },
  side: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  iconButton: { borderRadius: BUTTON_RADIUS,  width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 23, fontWeight: '600', textAlign: 'center', color: '#292929', letterSpacing: -0.3 },
  sheetRow: { minHeight: 80, paddingHorizontal: 20, paddingVertical: 12, gap: 12 },
  sheetTitle: { fontSize: 24, lineHeight: 30, fontWeight: '600', textAlign: 'left', letterSpacing: -0.5 },
  sheetSide: { width: 56, minHeight: 56 },
  // Dentro de un sheet, las pantallas internas (con volver) usan la misma barra de 80 que la raíz (con cerrar).
  sheetBackSide: { width: 44, minHeight: 56, marginLeft: -12, marginRight: -4, alignItems: 'flex-start' },
  sheetBack: { width: 44, minHeight: 56 },
  sheetClose: { borderRadius: BUTTON_RADIUS,  width: 56, minHeight: 56 },
  pressed: { opacity: 0.5 },
  titleButton: { flex: 1, minWidth: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingVertical: 3 },
  titleLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' },
  titleFlexible: { flex: 0, flexShrink: 1 },
  subtitle: { fontSize: 12, lineHeight: 16, color: '#737373', fontVariant: ['tabular-nums'] },
});
