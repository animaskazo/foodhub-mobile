import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { Camera, ChevronLeft, ChevronRight, ImagePlus, Maximize2, Sparkles, Trash2 } from 'lucide-react-native';
import Image from '../components/SkeletonImage';
import ScreenHeader from '../components/ScreenHeader';
import DoneOverlay from '../components/DoneOverlay';
import PhotoViewer from '../components/PhotoViewer';
import SegmentedControl from '../components/SegmentedControl';
import { Bone } from '../components/Skeleton';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import { fmtMoney } from '../lib/store';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { PAYMENT_METHODS, applyReceiptReading, draftFromExpense, emptyExpenseDraft, isoDate, shiftIsoDate, validateExpenseDraft } from '../lib/expenseData';
import { captureReceipt, deleteExpense, getExpenses, readReceipt, saveExpense, takeStagedReceipt, uploadReceipt } from '../lib/expenses';

const DATE = new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const KIND_OPTIONS = [{ key: 'variable', label: 'Variable' }, { key: 'fixed', label: 'Fijo mensual' }];
const dateLabel = iso => {
  const today = isoDate(new Date());
  if (iso === today) return 'Hoy';
  if (iso === shiftIsoDate(today, -1)) return 'Ayer';
  return DATE.format(new Date(`${iso}T12:00:00`)).replace(/\./g, '');
};

function Section({ title, hint, children }) {
  return <View style={s.section}>
    {title ? <Text style={s.heading} accessibilityRole="header">{title}</Text> : null}
    {hint ? <Text style={s.hint}>{hint}</Text> : null}
    <View style={s.card}>{children}</View>
  </View>;
}

function Pill({ label, selected, onPress, color }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}
    style={({ pressed }) => [s.pill, selected && s.pillSelected, pressed && !selected && { opacity: 0.6 }]}>
    {color ? <View style={[s.pillDot, { backgroundColor: color }]} /> : null}
    <Text style={[s.pillText, selected && s.pillTextSelected]} numberOfLines={1}>{label}</Text>
  </Pressable>;
}

export default function ExpenseEditorScreen() {
  const { id, scan } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  // Foto recién tomada en la lista: llega por un traspaso en memoria, no por la URL.
  const [photo, setPhoto] = useState(() => (scan ? takeStagedReceipt() : null));
  const [draft, setDraft] = useState(() => emptyExpenseDraft());
  const [categories, setCategories] = useState([]);
  const [existing, setExisting] = useState(null);
  const [loading, setLoading] = useState(!!id);
  const [reading, setReading] = useState(photo ? 'reading' : 'idle');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Confirmación visual (check sobre el contenido desenfocado) antes de volver a la lista.
  const [done, setDone] = useState(null);
  const [viewing, setViewing] = useState(false);
  const finish = useCallback(() => router.back(), []);
  const upload = useRef(null);
  const touched = useRef(false);

  // Sube la foto y la lee con IA en paralelo; lo leído completa los campos vacíos.
  const processPhoto = (asset, list) => {
    upload.current = uploadReceipt(asset);
    upload.current.catch(() => {});
    setReading('reading');
    readReceipt(asset)
      .then(result => {
        setDraft(current => applyReceiptReading(current, result, list));
        setReading('done');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }, () => setReading('error'));
  };

  useEffect(() => {
    let live = true;
    getExpenses()
      .then(data => {
        if (!live) return;
        const list = data.categories || [];
        setCategories(list);
        if (id) {
          const row = (data.rows || []).find(item => item.id === id);
          if (row) { setExisting(row); setDraft(draftFromExpense(row)); } else setError('No encontramos este gasto. Vuelve a la lista e inténtalo otra vez.');
        }
        if (photo && !touched.current) { touched.current = true; processPhoto(photo, list); }
      }, err => { if (live) setError(err?.message || 'No se pudieron cargar las categorías.'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // Solo al abrir: la foto inicial se procesa una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const update = (key, value) => { setDraft(current => ({ ...current, [key]: value })); setError(''); };

  const retake = async source => {
    try {
      const asset = await captureReceipt(source);
      if (!asset) return;
      setPhoto(asset);
      setDraft(current => ({ ...current, receiptUrl: null }));
      processPhoto(asset, categories);
    } catch (err) {
      Alert.alert('No se pudo abrir la foto', err?.message || 'Inténtalo de nuevo.');
    }
  };

  const removePhoto = () => {
    upload.current = null;
    setPhoto(null);
    setReading('idle');
    update('receiptUrl', null);
  };

  const save = async () => {
    Keyboard.dismiss();
    const problem = validateExpenseDraft(draft);
    if (problem) { setError(problem); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}); return; }
    setSaving(true);
    try {
      let receiptUrl = draft.receiptUrl;
      if (photo && upload.current) receiptUrl = await upload.current;
      await saveExpense({ ...draft, receiptUrl }, existing?.id || null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setDone('Guardado');
    } catch (err) {
      setError(err?.message || 'No se pudo guardar el gasto.');
      setSaving(false);
    }
  };

  const remove = () => {
    if (!existing) return;
    Alert.alert(existing.is_recurring ? 'Eliminar gasto fijo' : 'Eliminar gasto',
      existing.is_recurring ? 'Se elimina la serie mensual completa, también de los meses anteriores.' : 'Este gasto se eliminará.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: () => {
          setSaving(true);
          deleteExpense(existing.id).then(() => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); setDone('Eliminado'); }, err => { setError(err?.message || 'No se pudo eliminar.'); setSaving(false); });
        } },
      ]);
  };

  const busy = saving || loading;
  const preview = photo?.uri || draft.receiptUrl;
  const sortedCategories = [...categories].sort((a, b) => {
    const want = draft.recurring ? 'fijo' : 'variable';
    return (a.type === want ? 0 : 1) - (b.type === want ? 0 : 1);
  });

  return <SafeAreaView style={s.safe} edges={['top']}>
    <Stack.Screen options={{ animation: 'slide_from_right', gestureEnabled: !saving }} />
    <StatusBar style="dark" />
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={insets.top}>
      <ScreenHeader title={existing ? 'Editar gasto' : 'Nuevo gasto'} onBack={() => router.back()} backDisabled={saving} />
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        {/* Boleta o factura: la foto se guarda con el gasto y la IA completa los datos. */}
        <Section>
          {preview ? <>
            <Pressable onPress={() => setViewing(true)} accessibilityRole="imagebutton" accessibilityLabel="Foto de la boleta" accessibilityHint="Abre la foto a pantalla completa"
              style={({ pressed }) => pressed && { opacity: 0.85 }}>
              <Image source={{ uri: preview }} style={s.preview} contentFit="contain" accessible={false} />
              <View style={s.expand} pointerEvents="none"><Maximize2 size={16} color="#fff" strokeWidth={2.4} /></View>
            </Pressable>
            {reading === 'reading' ? <View style={s.status}><ActivityIndicator size="small" color="#111" /><Text style={s.statusText}>Leyendo la boleta…</Text></View>
              : reading === 'done' ? <View style={s.status}><Sparkles size={16} color="#111" /><Text style={s.statusText}>Completamos los datos con la boleta. Revísalos antes de guardar.</Text></View>
                : reading === 'error' ? <View style={s.status}><Text style={[s.statusText, s.statusError]}>No pudimos leer la boleta. Completa los datos a mano.</Text></View> : null}
            <View style={s.photoActions}>
              <Pressable onPress={() => retake('camera')} disabled={busy} accessibilityRole="button" style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]}>
                <Camera size={17} color="#111" /><Text style={s.actionText}>Cambiar foto</Text>
              </Pressable>
              <Pressable onPress={removePhoto} disabled={busy} accessibilityRole="button" style={({ pressed }) => [s.action, pressed && { opacity: 0.6 }]}>
                <Trash2 size={17} color="#111" /><Text style={s.actionText}>Quitar</Text>
              </Pressable>
            </View>
          </> : <View style={s.photoEmpty}>
            <Pressable onPress={() => retake('camera')} disabled={busy} accessibilityRole="button" accessibilityLabel="Fotografiar boleta o factura"
              style={({ pressed }) => [s.placeholder, pressed && { opacity: 0.7 }]}>
              <Camera size={26} color="#111" strokeWidth={1.8} />
              <Text style={s.placeholderTitle}>Fotografiar boleta o factura</Text>
              <Text style={s.placeholderDetail}>Completamos monto, fecha y categoría por ti</Text>
            </Pressable>
            <Pressable onPress={() => retake('library')} disabled={busy} accessibilityRole="button" style={({ pressed }) => [s.galleryLink, pressed && { opacity: 0.5 }]}>
              <ImagePlus size={16} color="#3A3A3C" /><Text style={s.galleryText}>Elegir de la galería</Text>
            </Pressable>
          </View>}
        </Section>

        <Section title="Detalle">
          {loading ? <View style={{ gap: 12 }}><Bone width="50%" height={36} /><Bone width="100%" height={48} /><Bone width="100%" height={48} /></View> : <>
            <Text style={s.label}>Monto</Text>
            <View style={s.money}>
              <Text style={s.currency}>$</Text>
              <TextInput style={s.moneyText} value={draft.amount} editable={!busy} keyboardType="number-pad" placeholder="0"
                onChangeText={value => update('amount', value.replace(/\D/g, ''))} accessibilityLabel="Monto del gasto en pesos" />
            </View>
            {Number(draft.amount) > 0 ? <Text style={s.amountEcho}>{fmtMoney(Number(draft.amount))}</Text> : null}
            <Text style={s.label}>Descripción</Text>
            <TextInput style={s.input} value={draft.description} editable={!busy} maxLength={200} placeholder="Ej: carne y verduras para la semana"
              onChangeText={value => update('description', value)} accessibilityLabel="Descripción del gasto" />
            <Text style={s.label}>Proveedor</Text>
            <TextInput style={s.input} value={draft.supplier} editable={!busy} maxLength={120} placeholder="Ej: Distribuidora Central"
              onChangeText={value => update('supplier', value)} accessibilityLabel="Proveedor" />
            <Text style={s.label}>{draft.recurring ? 'Desde' : 'Fecha'}</Text>
            <View style={s.dateRow}>
              <Pressable onPress={() => update('date', shiftIsoDate(draft.date, -1))} disabled={busy} hitSlop={6} accessibilityRole="button" accessibilityLabel="Día anterior" style={({ pressed }) => [s.dateStep, pressed && { opacity: 0.5 }]}>
                <ChevronLeft size={22} color="#111" />
              </Pressable>
              <Pressable onPress={() => update('date', isoDate(new Date()))} disabled={busy} accessibilityRole="button" accessibilityHint="Vuelve a hoy" style={s.dateValue}>
                <Text style={s.dateText}>{dateLabel(draft.date)}</Text>
              </Pressable>
              <Pressable onPress={() => update('date', shiftIsoDate(draft.date, 1))} disabled={busy || draft.date >= isoDate(new Date())} hitSlop={6} accessibilityRole="button" accessibilityLabel="Día siguiente"
                style={({ pressed }) => [s.dateStep, draft.date >= isoDate(new Date()) && { opacity: 0.3 }, pressed && { opacity: 0.5 }]}>
                <ChevronRight size={22} color="#111" />
              </Pressable>
            </View>
          </>}
        </Section>

        <Section title="Tipo" hint={draft.recurring ? 'Se repite automáticamente cada mes desde la fecha elegida (arriendo, sueldos, luz…).' : 'Una compra o pago puntual (insumos, mantenciones, delivery…).'}>
          <SegmentedControl options={KIND_OPTIONS} value={draft.recurring ? 'fixed' : 'variable'} onChange={key => update('recurring', key === 'fixed')} />
        </Section>

        <Section title="Categoría">
          {loading ? <Bone width="100%" height={88} /> : categories.length ? <View style={s.pills}>
            {sortedCategories.map(category => <Pill key={category.id} label={category.name} color={category.color}
              selected={draft.categoryId === category.id} onPress={() => update('categoryId', draft.categoryId === category.id ? null : category.id)} />)}
          </View> : <Text style={s.hintInCard}>Sin categorías disponibles. Puedes guardar el gasto igual.</Text>}
        </Section>

        <Section title="Medio de pago">
          <View style={s.pills}>
            {PAYMENT_METHODS.map(method => <Pill key={method.key} label={method.label} selected={draft.paymentMethod === method.key}
              onPress={() => update('paymentMethod', draft.paymentMethod === method.key ? null : method.key)} />)}
          </View>
        </Section>

        {existing ? <Pressable onPress={remove} disabled={busy} accessibilityRole="button" style={({ pressed }) => [s.delete, pressed && { opacity: 0.5 }]}>
          <Text style={s.deleteText}>{existing.is_recurring ? 'Eliminar gasto fijo' : 'Eliminar gasto'}</Text>
        </Pressable> : null}
      </ScrollView>

      {/* Acción principal a todo el ancho, siempre a mano. */}
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {error ? <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text> : null}
        <Pressable onPress={save} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: busy, busy: saving }}
          accessibilityLabel={existing ? 'Guardar cambios del gasto' : 'Guardar gasto'}
          style={({ pressed }) => [s.save, busy && { opacity: 0.5 }, pressed && { opacity: 0.8 }]}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveText}>{existing ? 'Guardar cambios' : 'Guardar gasto'}{Number(draft.amount) > 0 ? ` · ${fmtMoney(Number(draft.amount))}` : ''}</Text>}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
    {viewing && preview ? <PhotoViewer uri={preview} label="Foto de la boleta" onClose={() => setViewing(false)} /> : null}
    <DoneOverlay visible={!!done} label={done || ''} onDone={finish} />
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32 },
  section: { marginBottom: 24 },
  heading: { color: '#111', fontSize: 20, lineHeight: 26, letterSpacing: -0.4, fontWeight: '600', marginBottom: 10, paddingHorizontal: 4 },
  hint: { fontSize: 14, lineHeight: 20, color: '#6E6E73', marginTop: -4, marginBottom: 12, paddingHorizontal: 4 },
  hintInCard: { fontSize: 14, lineHeight: 20, color: '#6E6E73' },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 16 },
  preview: { width: '100%', height: 220, borderRadius: 14, backgroundColor: '#F2F2F2' },
  expand: { position: 'absolute', right: 10, bottom: 10, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0, 0, 0, 0.55)', alignItems: 'center', justifyContent: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  statusText: { flex: 1, fontSize: 14, lineHeight: 20, color: '#111' },
  statusError: { color: '#B42318' },
  photoActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  action: { minHeight: 44, borderRadius: 9999, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: '#D8D8D8' },
  actionText: { fontSize: 14, fontWeight: '600', color: '#111' },
  photoEmpty: { gap: 4 },
  placeholder: { minHeight: 136, borderRadius: 14, backgroundColor: SCREEN_BACKGROUND, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E5E5' },
  placeholderTitle: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: '#111', marginTop: 4 },
  placeholderDetail: { fontSize: 13, lineHeight: 18, color: '#6E6E73', textAlign: 'center' },
  galleryLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  galleryText: { fontSize: 15, fontWeight: '600', color: '#3A3A3C' },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: '#6E6E73', marginBottom: 6, marginTop: 14 },
  money: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E5E5E5' },
  currency: { fontSize: 26, color: '#6E6E73' },
  moneyText: { flex: 1, minWidth: 0, fontSize: 32, fontWeight: '600', letterSpacing: -0.8, color: '#111', paddingVertical: 4, fontVariant: ['tabular-nums'] },
  amountEcho: { fontSize: 13, color: '#6E6E73', marginTop: 6, fontVariant: ['tabular-nums'] },
  input: { backgroundColor: SCREEN_BACKGROUND, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, minHeight: 48, fontSize: 16, color: '#111' },
  dateRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: SCREEN_BACKGROUND, borderRadius: 10, minHeight: 48 },
  dateStep: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  dateValue: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  dateText: { fontSize: 16, fontWeight: '600', color: '#111', textTransform: 'capitalize' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { minHeight: 40, borderRadius: 9999, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: '#D8D8D8', backgroundColor: '#fff', maxWidth: '100%' },
  pillSelected: { backgroundColor: '#111', borderColor: '#111' },
  pillDot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { fontSize: 14, lineHeight: 20, color: '#3A3A3C', flexShrink: 1 },
  pillTextSelected: { color: '#fff', fontWeight: '600' },
  delete: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  deleteText: { fontSize: 16, fontWeight: '600', color: '#C4161C' },
  footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: SCREEN_BACKGROUND, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2E2DE' },
  error: { color: '#B42318', fontSize: 14, lineHeight: 19, marginBottom: 10, textAlign: 'center' },
  save: { minHeight: 56, borderRadius: BUTTON_RADIUS, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  saveText: { color: '#fff', fontSize: 17, fontWeight: '600' },
});
