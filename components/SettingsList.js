import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

// Piezas de lista al estilo de Ajustes de iOS: grupos con encabezado, filas de 52 pt
// con ícono a la izquierda y control a la derecha, y nota al pie.
export function Section({ title, footer, footerTone, children, style }) {
  const rows = React.Children.toArray(children).filter(Boolean);
  if (!rows.length) return null;
  return <View style={[list.section, style]}>
    {title ? <Text style={list.sectionTitle} accessibilityRole="header">{title}</Text> : null}
    <View style={list.group}>
      {rows.map((row, index) => React.cloneElement(row, { last: index === rows.length - 1 }))}
    </View>
    {footer ? <Text style={[list.footer, footerTone === 'warning' && list.footerWarning, footerTone === 'error' && list.footerError]}
      accessibilityLiveRegion={footerTone ? 'polite' : undefined}>{footer}</Text> : null}
  </View>;
}

function Leading({ Icon, tint, leading }) {
  if (leading) return <View style={list.leadingSlot}>{leading}</View>;
  return <View style={list.iconSlot}>{Icon ? <Icon size={20} color={tint || '#737373'} /> : null}</View>;
}

function Label({ title, detail, dim }) {
  return <View style={list.label}>
    <Text style={[list.title, dim && list.dim]} numberOfLines={1}>{title}</Text>
    {detail ? <Text style={list.detail} numberOfLines={2}>{detail}</Text> : null}
  </View>;
}

// Interruptor. Responde al instante (la vista cambia apenas se toca); mientras el
// servidor confirma, un indicador pequeño a la izquierda del switch muestra que se está guardando.
export function ToggleRow({ Icon, title, detail, value, onChange, disabled, busy, last, accessibilityHint }) {
  return <View style={list.row}>
    <Leading Icon={Icon} />
    <View style={[list.body, !last && list.divider]}>
      <Label title={title} detail={detail} dim={disabled} />
      {busy ? <ActivityIndicator size="small" color="#8E8E93" style={list.busy} /> : null}
      <Switch value={!!value} onValueChange={onChange} disabled={disabled}
        trackColor={{ false: '#E5E5EA', true: '#34C759' }} ios_backgroundColor="#E5E5EA"
        accessibilityLabel={title} accessibilityHint={accessibilityHint || detail} />
    </View>
  </View>;
}

// Fila que navega (chevron) o muestra un valor; `tint` la convierte en acción (p. ej. "Agregar").
export function LinkRow({ Icon, leading, title, detail, value, onPress, last, tint, accessory, accessibilityLabel, dim }) {
  const content = <>
    <Leading Icon={Icon} tint={tint} leading={leading} />
    <View style={[list.body, !last && list.divider]}>
      {tint ? <Text style={[list.title, list.grow, { color: tint }]} numberOfLines={1}>{title}</Text>
        : <Label title={title} detail={detail} dim={dim} />}
      {value ? <Text style={list.value} numberOfLines={1}>{value}</Text> : null}
      {accessory}
      {onPress && !tint ? <ChevronRight size={18} color="#C4C4C7" /> : null}
    </View>
  </>;
  if (!onPress) return <View style={list.row} accessible accessibilityLabel={accessibilityLabel || [title, detail, value].filter(Boolean).join(', ')}>{content}</View>;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel || [title, detail, value].filter(Boolean).join(', ')}
    style={({ pressed }) => [list.row, pressed && list.pressed]}>{content}</Pressable>;
}

export const list = StyleSheet.create({
  section: { marginBottom: 28 },
  sectionTitle: { color: '#6E6E73', fontSize: 13, fontWeight: '600', letterSpacing: 0.2, textTransform: 'uppercase', marginBottom: 8, marginHorizontal: 16 },
  footer: { color: '#6E6E73', fontSize: 13, lineHeight: 18, marginTop: 8, marginHorizontal: 16 },
  footerWarning: { color: '#B25000' },
  footerError: { color: '#D70015' },
  group: { backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, backgroundColor: '#fff' },
  pressed: { backgroundColor: '#EDEDEA' },
  iconSlot: { width: 24, alignItems: 'center', marginRight: 14 },
  leadingSlot: { marginRight: 12 },
  body: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 14, paddingVertical: 8 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  label: { flex: 1, minWidth: 0 },
  grow: { flex: 1 },
  title: { fontSize: 17, color: '#111', letterSpacing: -0.3 },
  dim: { color: '#8E8E93' },
  detail: { fontSize: 13, color: '#8E8E93', marginTop: 2, lineHeight: 17 },
  value: { fontSize: 15, color: '#8E8E93', fontVariant: ['tabular-nums'], flexShrink: 1 },
  busy: { transform: [{ scale: 0.8 }] },
});
