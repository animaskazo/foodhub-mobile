import React, { useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Globe, MessageCircle, Pencil, Store, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from './ScreenHeader';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_PRIMARY, BUTTON_RADIUS } from '../lib/buttonTheme';
import { CATEGORY_CHANNELS, CATEGORY_NAME_MAX, categoryFormChanged, categoryFormOf, validateCategoryForm } from '../lib/categories';
import { createCategory, updateCategory } from '../lib/categoryData';
import { discountFormOf, validateDiscountForm } from '../lib/discounts';
import DiscountRow from './DiscountEditor';

const ICONS = { show_in_pos: Store, show_online: Globe, show_in_whatsapp: MessageCircle };
const ERROR = '#C62828';

/**
 * Crear o editar una categoría: nombre y canales, igual que el formulario de la web.
 * Borrador con botón Guardar fijo abajo; cerrar con cambios pide confirmación.
 * `category` null = nueva.
 */
export default function CategoryEditorSheet({ visible, category, categories, onClose, onSaved }) {
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    {visible && <Editor key={category?.id || 'new'} category={category} categories={categories} onClose={onClose} onSaved={onSaved} />}
  </Modal>;
}

function Editor({ category, categories, onClose, onSaved }) {
  const insets = useSafeAreaInsets();
  const editing = !!category;
  const [initial] = useState(() => ({ ...categoryFormOf(category), discount: discountFormOf(category) }));
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const [focused, setFocused] = useState(false);
  const nameRef = useRef(null);

  const problem = validateCategoryForm(form, categories, category?.id) || validateDiscountForm(form.discount);
  const dirty = categoryFormChanged(form, initial) || JSON.stringify(form.discount) !== JSON.stringify(initial.discount);
  const canSave = !saving && !problem && (dirty || !editing);
  const shownProblem = touched && form.name.trim() ? problem : '';

  const close = () => {
    if (saving) return;
    if (!dirty) { onClose(); return; }
    Alert.alert('¿Descartar cambios?', 'Los cambios de esta categoría no se guardarán.', [
      { text: 'Seguir editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: onClose },
    ]);
  };

  const save = async () => {
    setTouched(true);
    if (!canSave) return;
    setSaving(true);
    setError('');
    try {
      const saved = editing ? await updateCategory(category.id, form) : await createCategory(form);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return <View style={s.screen}>
    <ScreenHeader variant="sheet" title={editing ? 'Editar categoría' : 'Nueva categoría'} onClose={close} closeDisabled={saving} />
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {/* El nombre parece un título: el lápiz dice que se puede escribir encima. Toda la tarjeta
            enfoca el campo; con foco y texto, el lápiz cede su lugar al botón de borrar de iOS. */}
        <Pressable onPress={() => nameRef.current?.focus()} disabled={saving} accessible={false}
          style={[s.card, s.nameCard, focused && s.nameCardFocused, shownProblem && s.nameCardError]}>
          <TextInput ref={nameRef} value={form.name} onChangeText={name => { setForm(f => ({ ...f, name })); setError(''); }}
            onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); setTouched(true); }}
            placeholder="Nombre de la categoría" placeholderTextColor="#8E8E93"
            accessibilityLabel="Nombre de la categoría" accessibilityHint="Toca para editar el nombre"
            autoFocus={!editing} maxLength={CATEGORY_NAME_MAX + 10}
            autoCapitalize="sentences" returnKeyType="done" editable={!saving} style={s.nameInput} />
          {focused && form.name ? <Pressable onPress={() => { setForm(f => ({ ...f, name: '' })); nameRef.current?.focus(); }}
            hitSlop={10} accessibilityRole="button" accessibilityLabel="Borrar nombre"
            style={({ pressed }) => [s.clear, pressed && s.pressed]}>
            <X size={12} color="#fff" strokeWidth={3} />
          </Pressable> : null}
          {!focused ? <View style={s.editBadge} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Pencil size={15} color="#6E6E73" strokeWidth={2.25} />
          </View> : null}
        </Pressable>
        {shownProblem ? <Text style={s.problem}>{shownProblem}</Text> : null}

        <Text style={s.sectionTitle}>Puntos de venta</Text>
        <View style={s.card}>
          {CATEGORY_CHANNELS.map((channel, index) => {
            const Icon = ICONS[channel.key];
            return <View key={channel.key} style={[s.channel, index > 0 && s.divider]}>
              <View style={s.channelIcon}><Icon size={18} color="#111" /></View>
              <View style={s.channelText}>
                <Text style={s.channelTitle}>{channel.title}</Text>
                <Text style={s.channelDescription}>{channel.description}</Text>
              </View>
              <Switch value={form[channel.key]} disabled={saving} accessibilityLabel={channel.title}
                onValueChange={on => setForm(f => ({ ...f, [channel.key]: on }))}
                trackColor={{ false: '#E5E5EA', true: '#000' }} thumbColor="#fff" ios_backgroundColor="#E5E5EA" />
            </View>;
          })}
        </View>
        <Text style={s.sectionTitle}>Descuento</Text>
        <View style={[s.card, s.discountCard]}>
          <DiscountRow scope="category" value={form.discount} disabled={saving}
            onChange={discount => { setForm(f => ({ ...f, discount })); setError(''); }} />
        </View>
        {editing ? <Text style={s.footnote}>
          Los productos se asignan a una categoría desde el editor de cada producto.
        </Text> : null}
      </ScrollView>
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {error ? <Text style={s.saveError}>{error}</Text> : null}
        <Pressable onPress={save} disabled={!canSave} accessibilityRole="button" accessibilityState={{ disabled: !canSave, busy: saving }}
          style={({ pressed }) => [s.save, !canSave && s.saveDisabled, pressed && s.pressed]}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveText}>{editing ? 'Guardar cambios' : 'Crear categoría'}</Text>}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 24 },
  card: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 16 },
  nameCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: 'transparent' },
  nameCardFocused: { borderColor: '#C7C7CC' },
  nameCardError: { borderColor: ERROR },
  nameInput: { flex: 1, minHeight: 56, fontSize: 19, fontWeight: '700', letterSpacing: -0.3, color: '#000', padding: 0 },
  // Lápiz en un círculo gris suave: se lee como «editable» sin competir con el nombre.
  editBadge: { width: 30, height: 30, borderRadius: 15, backgroundColor: SCREEN_BACKGROUND, alignItems: 'center', justifyContent: 'center' },
  clear: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#A1A1A6', alignItems: 'center', justifyContent: 'center', marginHorizontal: 5 },
  problem: { color: ERROR, fontSize: 13, marginTop: 8, marginHorizontal: 4 },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: '#111', marginTop: 28, marginBottom: 10, marginHorizontal: 4 },
  channel: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5EA' },
  channelIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: SCREEN_BACKGROUND, alignItems: 'center', justifyContent: 'center' },
  channelText: { flex: 1, minWidth: 0 },
  channelTitle: { fontSize: 15, fontWeight: '600', color: '#111' },
  channelDescription: { fontSize: 13, lineHeight: 18, color: '#6E6E73', marginTop: 2 },
  discountCard: { paddingVertical: 16 },
  footnote: { fontSize: 13, lineHeight: 18, color: '#8E8E93', marginTop: 12, marginHorizontal: 4 },
  footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: SCREEN_BACKGROUND },
  saveError: { color: ERROR, fontSize: 13, textAlign: 'center', marginBottom: 10 },
  save: { minHeight: 52, borderRadius: BUTTON_RADIUS, backgroundColor: BUTTON_PRIMARY, alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.35 },
  saveText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
