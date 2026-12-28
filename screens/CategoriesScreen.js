import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useFocusEffect } from 'expo-router';
import { ChevronRight, Plus, Tags } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from '../components/ScreenHeader';
import CategoryEditorSheet from '../components/CategoryEditorSheet';
import { Bone, SkeletonLines } from '../components/Skeleton';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_PRIMARY, BUTTON_RADIUS } from '../lib/buttonTheme';
import { peekMyStore } from '../lib/store';
import { categorySummary } from '../lib/categories';
import { getAdminCategories, peekAdminCategories, setCategoryActive } from '../lib/categoryData';

/**
 * Categorías del catálogo (admin), como Catálogo → Categorías en la web:
 * - El interruptor de cada fila enciende o apaga la categoría al instante (se guarda solo).
 * - Tocar la fila abre el editor (nombre y canales); «+» crea una nueva al final del orden.
 */
export default function CategoriesScreen() {
  const orgId = peekMyStore()?.org?.id;
  const [categories, setCategories] = useState(() => peekAdminCategories(orgId) || []);
  const [loading, setLoading] = useState(() => !peekAdminCategories(orgId));
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState({});
  const [editor, setEditor] = useState(null); // { category } | null
  const saving = useRef(new Set());
  const generation = useRef(0);

  const load = useCallback(async (force = false) => {
    if (saving.current.size) return;
    const version = ++generation.current;
    if (force) setRefreshing(true);
    setError('');
    try {
      const data = await getAdminCategories({ forceRefresh: force });
      if (version === generation.current) setCategories(data);
    } catch (err) {
      if (version === generation.current) setError(err.message);
    } finally {
      if (version === generation.current) { setLoading(false); setRefreshing(false); }
    }
  }, []);
  useFocusEffect(useCallback(() => {
    load();
    return () => { generation.current += 1; };
  }, [load]));

  async function toggle(category, isActive) {
    if (saving.current.has(category.id)) return;
    saving.current.add(category.id);
    generation.current += 1;
    Haptics.selectionAsync().catch(() => {});
    setPending(p => ({ ...p, [category.id]: true }));
    setCategories(list => list.map(c => c.id === category.id ? { ...c, is_active: isActive } : c));
    try {
      await setCategoryActive(category.id, isActive);
    } catch (err) {
      setCategories(list => list.map(c => c.id === category.id ? { ...c, is_active: category.is_active } : c));
      Alert.alert('No se pudo actualizar', `${category.name}: ${err.message}`);
    } finally {
      saving.current.delete(category.id);
      setPending(p => { const next = { ...p }; delete next[category.id]; return next; });
    }
  }

  const saved = () => {
    setEditor(null);
    load(true);
  };

  const add = () => setEditor({ category: null });

  return <SafeAreaView style={s.screen} edges={['top']}>
    <StatusBar style="dark" />
    <ScreenHeader title="Categorías" onBack={() => router.back()} action={
      <Pressable onPress={add} accessibilityRole="button" accessibilityLabel="Nueva categoría"
        style={({ pressed }) => [s.iconButton, pressed && s.pressed]}>
        <Plus size={22} color="#111" />
      </Pressable>
    } />
    <FlatList style={s.list} contentContainerStyle={s.content}
      data={loading ? [] : categories} keyExtractor={c => c.id} extraData={pending}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
      ListHeaderComponent={<>
        {error ? <View style={s.error}><Text style={s.errorText}>{error}</Text>
          <Pressable onPress={() => load(true)} accessibilityRole="button" hitSlop={8}><Text style={s.retry}>Reintentar</Text></Pressable></View> : null}
        {!loading && categories.length ? <Text style={s.hint}>Apaga una categoría para ocultarla, con sus productos, en todos los canales.</Text> : null}
        {loading ? <View style={s.card}>{[0, 1, 2, 3, 4].map(i => <View key={i} style={[s.row, i > 0 && s.divider]}>
          <SkeletonLines widths={['46%', '64%']} style={s.grow} /><Bone width={51} height={31} radius={16} />
        </View>)}</View> : null}
      </>}
      renderItem={({ item, index }) => {
        const off = item.is_active === false;
        return <View style={[s.rowCard, index === 0 && s.first, index === categories.length - 1 && s.last, index > 0 && s.divider]}>
          <Pressable style={({ pressed }) => [s.rowLink, pressed && s.pressed]} disabled={!!pending[item.id]}
            onPress={() => setEditor({ category: item })} accessibilityRole="button" accessibilityLabel={`Editar ${item.name}`}>
            <View style={s.grow}>
              <Text style={[s.name, off && s.nameOff]} numberOfLines={2}>{item.name}</Text>
              <Text style={s.summary} numberOfLines={1}>{categorySummary(item)}</Text>
            </View>
            <ChevronRight size={18} color="#C7C7CC" />
          </Pressable>
          <View style={s.control}>
            {pending[item.id] ? <ActivityIndicator size="small" color="#8E8E93" /> : null}
            <Switch value={!off} onValueChange={on => toggle(item, on)} disabled={!!pending[item.id]}
              accessibilityLabel={`${off ? 'Encender' : 'Apagar'} ${item.name}`}
              trackColor={{ false: '#E5E5EA', true: '#000' }} thumbColor="#fff" ios_backgroundColor="#E5E5EA" />
          </View>
        </View>;
      }}
      ListEmptyComponent={!loading && !error ? <View style={s.empty}>
        <Tags size={40} color="#8E8E93" />
        <Text style={s.emptyTitle}>Sin categorías</Text>
        <Text style={s.emptyText}>Crea la primera para ordenar tus productos en el POS y la tienda.</Text>
        <Pressable onPress={add} accessibilityRole="button" style={({ pressed }) => [s.emptyButton, pressed && s.pressed]}>
          <Text style={s.emptyButtonText}>Crear categoría</Text>
        </Pressable>
      </View> : null}
    />
    <CategoryEditorSheet visible={!!editor} category={editor?.category || null} categories={categories}
      onClose={() => setEditor(null)} onSaved={saved} />
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  list: { backgroundColor: SCREEN_BACKGROUND },
  content: { padding: 16, paddingBottom: 40, flexGrow: 1 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  hint: { fontSize: 13, lineHeight: 18, color: '#6E6E73', marginBottom: 12, marginHorizontal: 4 },
  card: { backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68 },
  rowCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', paddingLeft: 14, paddingRight: 14, minHeight: 68 },
  first: { borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  last: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5EA' },
  rowLink: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 68, paddingRight: 8 },
  grow: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#000' },
  nameOff: { color: '#8E8E93' },
  summary: { fontSize: 13, lineHeight: 18, color: '#6E6E73', marginTop: 2 },
  control: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  error: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, marginHorizontal: 4 },
  errorText: { color: '#FF3B30', fontSize: 13, flex: 1 },
  retry: { fontSize: 14, fontWeight: '600', color: '#000' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginTop: 12 },
  emptyText: { fontSize: 14, lineHeight: 20, color: '#8E8E93', textAlign: 'center', marginTop: 6 },
  emptyButton: { marginTop: 20, minHeight: 48, paddingHorizontal: 24, borderRadius: BUTTON_RADIUS, backgroundColor: BUTTON_PRIMARY, justifyContent: 'center' },
  emptyButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
