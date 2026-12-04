import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, ScrollView, Pressable, Switch, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator, Alert, Keyboard } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { randomUUID } from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useVideoPlayer, VideoView } from 'expo-video';
import { ImagePlus, Video, Trash2, Plus, Check } from 'lucide-react-native';
import Image from '../components/SkeletonImage';
import ScreenHeader from '../components/ScreenHeader';
import { Bone, SkeletonField, SkeletonRow, SkeletonLines } from '../components/Skeleton';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { getProductForEdit, saveEditedProduct } from '../lib/productEditor';
import { productEditorDraft, validateProductDraft } from '../lib/productEditorForm';

function VideoPreview({ uri }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={s.preview} nativeControls contentFit="contain" />;
}
function Section({ title, description, children }) {
  return <View style={s.section}>
    <Text style={s.heading} accessibilityRole="header">{title}</Text>
    {!!description && <Text style={s.sectionDescription}>{description}</Text>}
    <View style={s.card}>{children}</View>
  </View>;
}
function MediaPlaceholder({ Icon, title, detail, onPress, disabled }) {
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={title}
    style={({ pressed }) => [s.mediaPlaceholder, pressed && s.pressed, disabled && s.disabled]}>
    <Icon size={28} strokeWidth={1.5} color="#111" />
    <Text style={s.mediaTitle}>{title}</Text><Text style={s.hint}>{detail}</Text>
  </Pressable>;
}
function EditorSkeleton() {
  return <>
    <Section title="Información principal">
      <Text style={s.label}>Nombre del producto</Text><SkeletonField height={49} />
      <Text style={s.label}>Precio</Text><SkeletonField height={50} />
      <Text style={s.label}>Descripción</Text><SkeletonField height={96} multiline />
      <View style={s.availability}><SkeletonLines widths={[132]} height={12} /><Bone width={51} height={31} radius={16} /></View>
    </Section>
    <Section title="Imagen" description="Imagen principal del catálogo."><Bone height={190} radius={14} /></Section>
    <Section title="Video"><Bone height={136} radius={14} /></Section>
    <Section title="Variantes"><SkeletonRow lines={1} trailing /><SkeletonRow lines={1} trailing /></Section>
    <Section title="Categorías"><SkeletonLines widths={['64%', '42%']} /></Section>
  </>;
}
function Action({ label, Icon = Plus, onPress, disabled, destructive = false }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.action, pressed && s.pressed, disabled && s.disabled]}>
    <Icon size={18} color={destructive ? '#B42318' : '#111'} /><Text style={[s.actionText, destructive && { color: '#B42318' }]}>{label}</Text>
  </Pressable>;
}

export default function ProductEditorScreen() {
  const { id } = useLocalSearchParams();
  const productId = Array.isArray(id) ? id[0] : id;
  const insets = useSafeAreaInsets();
  const [loaded, setLoaded] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [progress, setProgress] = useState('');
  const [allowLeave, setAllowLeave] = useState(false);
  const lock = useRef(false);
  const initial = useRef(null);
  useEffect(() => {
    let active = true;
    getProductForEdit(productId).then(data => {
      if (!active) return;
      const value = productEditorDraft(data.product);
      initial.current = value;
      setDraft(value); setLoaded(data); setError('');
    }).catch(err => { if (active) setError(err.message || 'No se pudo cargar el producto.'); });
    return () => { active = false; };
  }, [productId, retry]);
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(initial.current);
  const disablePrevention = usePreventRemove(!allowLeave && (saving || dirty), ({ repeat }) => {
    if (lock.current) return;
    Alert.alert('¿Salir sin guardar?', 'Los cambios de este producto no se guardarán.', [
      { text: 'Seguir editando', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: () => { setAllowLeave(true); repeat(); } },
    ]);
  });
  const back = () => { if (!lock.current) { if (router.canGoBack()) router.back(); else router.replace('/products'); } };
  const update = (key, value) => { setDraft(current => ({ ...current, [key]: value })); setError(''); };
  const updateGroup = (id, callback) => update('groups', draft.groups.map(group => group.id === id ? callback(group) : group));
  const editOption = (groupId, optionId, key, value) => updateGroup(groupId, group => ({ ...group, options: group.options.map(option => option.id === optionId ? { ...option, [key]: value } : option) }));
  const pick = async kind => {
    if (saving || picking) return;
    setPicking(true);
    try {
      if (kind === 'video' && Platform.OS === 'ios') {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) { Alert.alert('Acceso a tus videos', 'Permite el acceso a Fotos en los ajustes para elegir un video.'); return; }
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: kind === 'video' ? ['videos'] : ['images'], allowsEditing: kind === 'image', aspect: [4, 3], quality: 0.85 });
      if (result.canceled) return;
      const asset = result.assets[0];
      const max = kind === 'video' ? 25 : 10;
      if (asset.fileSize > max * 1024 * 1024) throw new Error(`El archivo debe pesar menos de ${max} MB.`);
      const media = { uri: asset.uri, asset };
      if (kind === 'image') update('images', [{ id: draft.images[0]?.id || randomUUID(), ...media }, ...draft.images.slice(1)]);
      else update('video', media);
    } catch (err) { setError(err.message || 'No se pudo seleccionar el archivo.'); }
    finally { setPicking(false); }
  };
  const save = async () => {
    if (!draft || !loaded || lock.current || picking) return;
    try { validateProductDraft(draft); } catch (err) { setError(err.message); return; }
    lock.current = true; setSaving(true); setError(''); Keyboard.dismiss();
    try {
      await saveEditedProduct(loaded.product, draft, initial.current, setProgress);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setAllowLeave(true); disablePrevention();
      if (router.canGoBack()) router.back(); else router.replace('/products');
    } catch (err) {
      setError(err.message || 'No se pudo guardar. Tus cambios siguen aquí.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally { lock.current = false; setSaving(false); setProgress(''); }
  };
  const busy = saving || picking;
  return <SafeAreaView style={s.safe} edges={['top']}>
    <Stack.Screen options={{ animation: 'slide_from_right', gestureEnabled: false }} />
    <StatusBar style="dark" />
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={insets.top}>
      <ScreenHeader title="Editar producto" onBack={back} backDisabled={saving} actionWidth={96} action={
        <Pressable onPress={save} disabled={!draft || busy || !dirty} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
          accessibilityRole="button" accessibilityLabel={saving ? progress || 'Guardando producto' : 'Guardar producto'}
          accessibilityState={{ disabled: !draft || busy || !dirty, busy: saving }}
          style={({ pressed }) => [s.headerSave, (!draft || busy || !dirty) && s.disabled, pressed && s.pressed]}>
          {saving ? <ActivityIndicator size="small" color="#fff" style={{ width: 16, height: 16 }} /> : <Check size={16} color="#fff" strokeWidth={2.5} />}
          <Text style={s.headerSaveText}>Guardar</Text>
        </Pressable>
      } />
      {draft && (!!error || saving) && <View style={s.feedback}>
        <Text accessibilityLiveRegion="polite" style={error ? [s.error, { marginBottom: 0 }] : s.hint}>{error || progress || 'Guardando producto…'}</Text>
      </View>}
      {!draft ? <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 32 }]}>
        {error ? <View style={s.card}><Text style={s.error}>{error}</Text><Action label="Reintentar" onPress={() => { setError(''); setRetry(value => value + 1); }} /></View>
          : <EditorSkeleton />}
      </ScrollView> : <ScrollView contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        <Section title="Información principal">
          <Text style={s.label}>Nombre del producto</Text>
          <TextInput style={[s.input, s.nameInput]} value={draft.name} editable={!busy} onChangeText={value => update('name', value)} maxLength={120} placeholder="Nombre" accessibilityLabel="Nombre del producto" />
          <Text style={s.label}>Precio</Text>
          <View style={[s.moneyInput, s.mainPrice]}><Text style={s.mainCurrency}>$</Text><TextInput style={[s.moneyText, s.mainPriceText]} value={draft.price} editable={!busy} keyboardType="number-pad" onChangeText={value => update('price', value.replace(/\D/g, ''))} placeholder="0" accessibilityLabel="Precio del producto en pesos" /></View>
          <Text style={s.label}>Descripción</Text>
          <TextInput style={[s.input, s.description]} value={draft.description} editable={!busy} onChangeText={value => update('description', value)} maxLength={2000} multiline placeholder="Describe el producto" accessibilityLabel="Descripción del producto" textAlignVertical="top" />
          <View style={s.availability}>
            <Text style={s.rowLabel}>Disponible para vender</Text>
            <Switch value={draft.status === 'available'} onValueChange={value => update('status', value ? 'available' : 'unavailable')}
              disabled={busy} trackColor={{ false: '#E5E5EA', true: '#000' }} thumbColor="#fff" accessibilityLabel="Producto disponible para vender" />
          </View>
        </Section>
        <Section title="Imagen" description="Imagen principal del catálogo.">
          {draft.images[0] ? <Image source={{ uri: draft.images[0].uri }} style={s.preview} resizeMode="cover" />
            : <MediaPlaceholder Icon={ImagePlus} title="Agregar imagen" detail="Imagen principal · hasta 10 MB" onPress={() => pick('image')} disabled={busy} />}
          {!!draft.images.length && <View style={s.actions}>
            <Action label={draft.images.length ? 'Cambiar imagen' : 'Agregar imagen'} Icon={ImagePlus} onPress={() => pick('image')} disabled={busy} />
            {!!draft.images.length && <Action label="Quitar" Icon={Trash2} destructive onPress={() => update('images', draft.images.slice(1))} disabled={busy} />}
          </View>}
        </Section>
        <Section title="Video">
          {draft.video ? <VideoPreview key={draft.video.uri} uri={draft.video.uri} />
            : <MediaPlaceholder Icon={Video} title="Agregar video" detail="Opcional · hasta 25 MB" onPress={() => pick('video')} disabled={busy} />}
          {!!draft.video && <View style={s.actions}>
            <Action label={draft.video ? 'Cambiar video' : 'Agregar video'} Icon={Video} onPress={() => pick('video')} disabled={busy} />
            {draft.video && <Action label="Quitar" Icon={Trash2} destructive onPress={() => update('video', null)} disabled={busy} />}
          </View>}
        </Section>
        <View style={s.section}>
          <Text style={s.heading} accessibilityRole="header">Variantes</Text>
          <Text style={s.sectionDescription}>Opciones y precios completos para elegir al vender.</Text>
          {draft.groups.map(group => <View key={group.id} style={[s.card, s.variantGroup]}>
            <View style={s.groupHeading}><TextInput style={[s.input, s.groupNameInput, s.grow]} value={group.name} editable={!busy} onChangeText={value => updateGroup(group.id, g => ({ ...g, name: value }))} maxLength={80} placeholder="Nombre del grupo" accessibilityLabel="Nombre del grupo de variantes" />
              <Pressable accessibilityRole="button" accessibilityLabel={`Quitar grupo ${group.name}`} disabled={busy} style={s.iconButton} onPress={() => Alert.alert('Quitar grupo', `¿Quitar ${group.name || 'este grupo'} y sus opciones del producto?`, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Quitar', style: 'destructive', onPress: () => update('groups', draft.groups.filter(g => g.id !== group.id)) }])}><Trash2 size={18} color="#737373" /></Pressable>
            </View>
            <View style={s.switchRow}><Text style={s.rowLabel}>Selección obligatoria</Text><Switch value={group.required} disabled={busy} onValueChange={required => updateGroup(group.id, g => ({ ...g, required }))} trackColor={{ false: '#E5E5EA', true: '#000' }} thumbColor="#fff" accessibilityLabel={`Selección obligatoria de ${group.name}`} /></View>
            <View style={s.optionLabels}><Text style={s.optionColumnLabel}>Opción</Text><Text style={s.priceColumnLabel}>Precio</Text><View style={{ width: 44 }} /></View>
            {group.options.map(option => <View key={option.id} style={s.optionRow}>
              <TextInput style={[s.input, s.grow]} value={option.name} editable={!busy} onChangeText={value => editOption(group.id, option.id, 'name', value)} maxLength={80} placeholder="Variante" accessibilityLabel="Nombre de la variante" />
              <View style={[s.moneyInput, s.optionMoney]}><Text style={s.currency}>$</Text><TextInput style={s.moneyText} value={option.price} editable={!busy} keyboardType="number-pad" onChangeText={value => editOption(group.id, option.id, 'price', value.replace(/\D/g, ''))} placeholder="0" accessibilityLabel={`Precio completo de ${option.name || 'la variante'}`} /></View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Quitar variante ${option.name}`} disabled={busy} style={s.removeOption} onPress={() => updateGroup(group.id, g => ({ ...g, options: g.options.filter(o => o.id !== option.id) }))}><Trash2 size={17} color="#737373" /></Pressable>
            </View>)}
            <Action label="Agregar variante" disabled={busy} onPress={() => updateGroup(group.id, g => ({ ...g, options: [...g.options, { id: randomUUID(), name: '', price: draft.price || '0' }] }))} />
          </View>)}
          {!draft.groups.length && <View style={s.emptyVariants}><Text style={s.emptyTitle}>Un producto, distintas opciones</Text><Text style={s.hint}>Agrega tamaños, sabores u otras variantes.</Text></View>}
          <Action label="Agregar grupo de variantes" disabled={busy} onPress={() => update('groups', [...draft.groups, { id: randomUUID(), name: '', required: false, options: [{ id: randomUUID(), name: '', price: draft.price || '0' }] }])} />
        </View>
        <Section title="Categorías" description="Elige dónde aparecerá en tu catálogo.">
          <View style={s.categoryList}>{loaded.categories.length ? loaded.categories.map(category => {
            const selected = draft.categoryIds.includes(category.id);
            return <Pressable key={category.id} disabled={busy} accessibilityRole="checkbox" accessibilityLabel={category.name} accessibilityState={{ checked: selected }} style={({ pressed }) => [s.category, selected && s.categorySelected, pressed && s.pressed]}
              onPress={() => update('categoryIds', selected ? draft.categoryIds.filter(id => id !== category.id) : [...draft.categoryIds, category.id])}>
              {selected && <Check size={15} color="#fff" strokeWidth={2.5} />}<Text style={[s.categoryLabel, selected && s.categoryLabelSelected]}>{category.name}</Text>
            </Pressable>;
          }) : <Text style={s.hint}>No hay categorías disponibles.</Text>}</View>
          {!draft.categoryIds.length && <Text style={s.hint}>Se mostrará en Sin categoría.</Text>}
        </Section>
      </ScrollView>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' }, screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32 },
  section: { marginBottom: 28 }, heading: { color: '#111', fontSize: 20, lineHeight: 26, letterSpacing: -0.4, fontWeight: '600', marginBottom: 12 },
  sectionDescription: { fontSize: 14, lineHeight: 20, color: '#6E6E73', marginTop: -6, marginBottom: 16 },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 16 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: '#6E6E73', marginBottom: 4, marginTop: 12 },
  input: { backgroundColor: SCREEN_BACKGROUND, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, minHeight: 48, fontSize: 16, color: '#111' },
  nameInput: { backgroundColor: '#fff', fontSize: 24, fontWeight: '600', letterSpacing: -0.5, paddingHorizontal: 0, paddingTop: 4, paddingBottom: 16, borderRadius: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E5E5E5' },
  description: { minHeight: 96, fontSize: 15, lineHeight: 22 },
  moneyInput: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: SCREEN_BACKGROUND, borderRadius: 10, paddingHorizontal: 12 },
  currency: { fontSize: 15, color: '#6E6E73' }, moneyText: { flex: 1, minWidth: 0, color: '#111', fontSize: 16, paddingVertical: 12 },
  mainPrice: { backgroundColor: '#fff', paddingHorizontal: 0, borderRadius: 0, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E5E5E5' },
  mainCurrency: { fontSize: 24, fontWeight: '400', color: '#6E6E73' }, mainPriceText: { fontSize: 28, fontWeight: '600', letterSpacing: -0.7, paddingVertical: 4 },
  availability: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 16, marginTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5E5' },
  preview: { width: '100%', height: 190, borderRadius: 14, backgroundColor: '#F2F2F2', overflow: 'hidden' },
  mediaPlaceholder: { minHeight: 136, borderRadius: 14, backgroundColor: SCREEN_BACKGROUND, alignItems: 'center', justifyContent: 'center', padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E5E5' },
  mediaTitle: { marginTop: 10, fontSize: 16, lineHeight: 22, fontWeight: '500', color: '#111' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  action: { minHeight: 44, borderRadius: 9999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: '#D8D8D8' },
  actionText: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#111' },
  hint: { fontSize: 13, lineHeight: 19, color: '#6E6E73', marginTop: 4 }, grow: { flex: 1, minWidth: 0 },
  variantGroup: { marginBottom: 12 }, groupHeading: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  groupNameInput: { backgroundColor: '#fff', paddingHorizontal: 0, fontSize: 18, fontWeight: '600', letterSpacing: -0.3 },
  iconButton: { width: 44, height: 44, borderRadius: 9999, alignItems: 'center', justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 14, marginBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E5E5E5' },
  rowLabel: { flex: 1, fontSize: 15, lineHeight: 21, color: '#111' },
  optionLabels: { flexDirection: 'row', gap: 6, marginBottom: 6 }, optionColumnLabel: { flex: 1, fontSize: 12, color: '#6E6E73', paddingLeft: 12 }, priceColumnLabel: { width: 100, fontSize: 12, color: '#6E6E73', paddingLeft: 8 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }, optionMoney: { width: 100, paddingHorizontal: 8 },
  removeOption: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9999 },
  emptyVariants: { padding: 20, backgroundColor: '#fff', borderRadius: 20, marginBottom: 12 }, emptyTitle: { color: '#111', fontSize: 16, lineHeight: 22, fontWeight: '500' },
  categoryList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  category: { minHeight: 44, borderRadius: 9999, paddingVertical: 10, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: '#D8D8D8', maxWidth: '100%' },
  categorySelected: { backgroundColor: '#111', borderColor: '#111' }, categoryLabel: { fontSize: 14, lineHeight: 20, color: '#3A3A3C', flexShrink: 1 }, categoryLabelSelected: { color: '#fff', fontWeight: '500' },
  headerSave: { minHeight: 32, marginRight: 4, borderRadius: 9999, backgroundColor: '#000', paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  headerSaveText: { color: '#fff', fontSize: 13, lineHeight: 18, fontWeight: '600' },
  feedback: { paddingHorizontal: 20, paddingVertical: 10, backgroundColor: '#fff' },
  error: { color: '#B42318', fontSize: 13, lineHeight: 19, marginBottom: 12 }, disabled: { opacity: 0.4 }, pressed: { opacity: 0.65 },
});
