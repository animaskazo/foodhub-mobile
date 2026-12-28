import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pencil, Plus } from 'lucide-react-native';
import ScreenHeader from './ScreenHeader';
import DiscountDateField from './DiscountDateField';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_PRIMARY, BUTTON_RADIUS } from '../lib/buttonTheme';
import { fmtMoney } from '../lib/store';
import {
  DISCOUNTS_ENABLED, DISCOUNT_CHANNELS, DISCOUNT_CHANNEL_LABELS, dayToStart, discountAmountFor, discountLabel, validateDiscountForm,
} from '../lib/discounts';

const ERROR = '#C62828';
const shortDay = value => dayToStart(value)?.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '');

// «en todos los canales, hasta el 31 dic» (mismo texto que la web).
export function discountDetails(form) {
  const names = form.discount_channels.map(c => DISCOUNT_CHANNEL_LABELS[c]);
  const where = names.length === DISCOUNT_CHANNELS.length ? 'en todos los canales'
    : names.length ? `solo en ${names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0]}` : 'sin canales';
  const { discount_starts_at: from, discount_ends_at: to } = form;
  const when = from && to ? `del ${shortDay(from)} al ${shortDay(to)}`
    : from ? `desde el ${shortDay(from)}` : to ? `hasta el ${shortDay(to)}` : 'sin fecha de término';
  return `${where}, ${when}`;
}

/**
 * Fila «Descuento activo» de los editores (producto y categoría), como en la web: interruptor a la
 * derecha; el descuento en grande, dónde y cuándo rige, y debajo el botón que abre la hoja con el
 * precio, los puntos de venta y la vigencia. Se guarda con el resto del editor.
 */
export default function DiscountRow({ value, onChange, scope = 'product', basePrice, disabled }) {
  const [open, setOpen] = useState(false);
  const configured = Number(value.discount_value) > 0 && !validateDiscountForm({ ...value, discount_active: true });
  const on = configured && value.discount_active && DISCOUNTS_ENABLED;
  const tag = configured ? discountLabel(value).replace('-', '−') : '';

  return <View>
    <View style={s.top}>
      <View style={s.grow}>
        <Text style={s.title}>Descuento activo</Text>
        {configured ? <View style={s.summary}>
          <Text style={[s.tag, !on && s.tagOff]}>{tag}</Text>
          <Text style={s.details}>{discountDetails(value)}</Text>
        </View> : <Text style={s.hint}>
          {scope === 'category'
            ? 'Rebaja el precio de los productos de esta categoría en el POS, la tienda o WhatsApp.'
            : 'Rebaja el precio de este producto en el POS, la tienda o WhatsApp.'}
        </Text>}
      </View>
      <Switch value={on} disabled={disabled || !configured || !DISCOUNTS_ENABLED} accessibilityLabel="Descuento activo"
        onValueChange={next => onChange({ ...value, discount_active: next })}
        trackColor={{ false: '#E5E5EA', true: '#000' }} thumbColor="#fff" ios_backgroundColor="#E5E5EA" />
    </View>
    <Pressable onPress={() => setOpen(true)} disabled={disabled} accessibilityRole="button"
      style={({ pressed }) => [s.editButton, pressed && s.pressed]}>
      {configured ? <Pencil size={15} color="#111" /> : <Plus size={16} color="#111" />}
      <Text style={s.editText}>{configured ? 'Editar descuento' : 'Configurar descuento'}</Text>
    </Pressable>
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
      {open && <DiscountSheet initial={value} scope={scope} basePrice={basePrice}
        onCancel={() => setOpen(false)} onApply={next => { onChange(next); setOpen(false); }} />}
    </Modal>
  </View>;
}

function DiscountSheet({ initial, scope, basePrice, onCancel, onApply }) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(initial);
  const set = patch => setDraft(d => ({ ...d, ...patch }));
  const hasValue = Number(draft.discount_value) > 0;
  const problem = hasValue ? validateDiscountForm({ ...draft, discount_active: true }) : '';
  const price = Math.round(Number(basePrice) || 0);
  const preview = scope === 'product' && hasValue && !problem && price > 0
    ? price - discountAmountFor(draft.discount_type, draft.discount_value, price) : null;
  const toggleChannel = channel => set({
    discount_channels: draft.discount_channels.includes(channel)
      ? draft.discount_channels.filter(c => c !== channel)
      : DISCOUNT_CHANNELS.filter(c => c === channel || draft.discount_channels.includes(c)),
  });
  const apply = () => { if (!problem) onApply(hasValue ? draft : { ...draft, discount_active: false }); };

  return <View style={s.sheet}>
    <ScreenHeader variant="sheet" title="Descuento" onClose={onCancel} />
    <KeyboardAvoidingView style={s.grow} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        <Text style={s.lead}>
          {scope === 'category'
            ? 'Aplica a los productos de esta categoría que no tengan un descuento propio.'
            : 'Si el producto tiene descuento propio, manda sobre el de su categoría. No se combina con cupones.'}
        </Text>

        <Text style={s.section}>Precio</Text>
        <View style={s.card}>
          <View style={s.segment} accessibilityRole="radiogroup">
            {[['percentage', 'Porcentaje'], ['fixed', 'Monto']].map(([type, label]) => {
              const selected = draft.discount_type === type;
              return <Pressable key={type} onPress={() => set({ discount_type: type })} accessibilityRole="radio" accessibilityState={{ selected }}
                style={[s.segmentItem, selected && s.segmentSelected]}>
                <Text style={[s.segmentText, selected && s.segmentTextSelected]}>{label}</Text>
              </Pressable>;
            })}
          </View>
          <View style={s.valueRow}>
            {draft.discount_type === 'fixed' ? <Text style={s.affix}>$</Text> : null}
            <TextInput value={draft.discount_value} onChangeText={text => set({ discount_value: text.replace(/\D/g, '') })}
              keyboardType="number-pad" autoFocus={!hasValue} placeholder={draft.discount_type === 'percentage' ? '20' : '1.000'}
              placeholderTextColor="#C7C7CC" style={s.valueInput} maxLength={draft.discount_type === 'percentage' ? 3 : 9}
              accessibilityLabel={draft.discount_type === 'percentage' ? 'Porcentaje de descuento' : 'Monto de descuento en pesos'} />
            {draft.discount_type === 'percentage' ? <Text style={s.affix}>%</Text> : null}
          </View>
          {preview !== null ? <Text style={s.preview}>
            <Text style={s.before}>{fmtMoney(price)}</Text>{'  '}<Text style={s.after}>{fmtMoney(preview)}</Text>
            {'  con descuento. Los extras se cobran completos.'}
          </Text> : null}
        </View>

        <Text style={s.section}>Puntos de venta</Text>
        <View style={s.card}>
          {DISCOUNT_CHANNELS.map((channel, index) => <View key={channel} style={[s.channel, index > 0 && s.divider]}>
            <Text style={s.channelLabel}>{DISCOUNT_CHANNEL_LABELS[channel]}</Text>
            <Switch value={draft.discount_channels.includes(channel)} onValueChange={() => toggleChannel(channel)}
              accessibilityLabel={`Descuento en ${DISCOUNT_CHANNEL_LABELS[channel]}`}
              trackColor={{ false: '#E5E5EA', true: '#000' }} thumbColor="#fff" ios_backgroundColor="#E5E5EA" />
          </View>)}
        </View>

        <Text style={s.section}>Vigencia</Text>
        <View style={s.card}>
          <DiscountDateField label="Desde" value={draft.discount_starts_at} onChange={v => set({ discount_starts_at: v })} />
          <View style={s.divider} />
          <DiscountDateField label="Hasta" value={draft.discount_ends_at} minimumDate={draft.discount_starts_at || undefined}
            onChange={v => set({ discount_ends_at: v })} />
        </View>
        <Text style={s.footnote}>Opcional. Sin fechas, rige mientras esté activo. El último día se incluye completo.</Text>

        {problem ? <Text style={s.problem}>{problem}</Text> : null}
      </ScrollView>
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Pressable onPress={apply} disabled={!!problem} accessibilityRole="button" accessibilityState={{ disabled: !!problem }}
          style={({ pressed }) => [s.apply, problem && s.applyDisabled, pressed && s.pressed]}>
          <Text style={s.applyText}>Aplicar</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  </View>;
}

const s = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontSize: 15, fontWeight: '600', color: '#111' },
  summary: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 10, rowGap: 2, marginTop: 6 },
  tag: { fontSize: 28, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6, color: '#000', fontVariant: ['tabular-nums'] },
  tagOff: { color: '#AEAEB2' },
  details: { fontSize: 14, lineHeight: 19, color: '#6E6E73' },
  hint: { fontSize: 13, lineHeight: 18, color: '#6E6E73', marginTop: 4 },
  editButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, marginTop: 12,
    borderRadius: BUTTON_RADIUS, borderWidth: 1, borderColor: '#D1D1D6', backgroundColor: '#fff' },
  editText: { fontSize: 14, fontWeight: '600', color: '#111' },
  pressed: { opacity: 0.6 },
  sheet: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { padding: 16, paddingBottom: 24 },
  lead: { fontSize: 14, lineHeight: 20, color: '#6E6E73', marginHorizontal: 4 },
  section: { fontSize: 17, fontWeight: '700', color: '#111', marginTop: 24, marginBottom: 10, marginHorizontal: 4 },
  card: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 4 },
  segment: { flexDirection: 'row', backgroundColor: '#EEEEF0', borderRadius: 10, padding: 2, marginTop: 12 },
  segmentItem: { flex: 1, minHeight: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  segmentText: { fontSize: 14, fontWeight: '600', color: '#6E6E73' },
  segmentTextSelected: { color: '#000' },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8 },
  affix: { fontSize: 34, fontWeight: '700', color: '#8E8E93' },
  valueInput: { flex: 1, fontSize: 34, fontWeight: '800', letterSpacing: -0.8, color: '#000', padding: 0, minHeight: 56, fontVariant: ['tabular-nums'] },
  preview: { fontSize: 13, lineHeight: 19, color: '#6E6E73', paddingBottom: 12 },
  before: { color: '#AEAEB2', textDecorationLine: 'line-through' },
  after: { color: '#000', fontWeight: '700' },
  channel: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  channelLabel: { fontSize: 15, color: '#111' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5EA' },
  footnote: { fontSize: 13, lineHeight: 18, color: '#8E8E93', marginTop: 8, marginHorizontal: 4 },
  problem: { color: ERROR, fontSize: 14, marginTop: 16, marginHorizontal: 4 },
  footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: SCREEN_BACKGROUND },
  apply: { minHeight: 52, borderRadius: BUTTON_RADIUS, backgroundColor: BUTTON_PRIMARY, alignItems: 'center', justifyContent: 'center' },
  applyDisabled: { opacity: 0.35 },
  applyText: { color: '#fff', fontSize: 17, fontWeight: '600' },
});
