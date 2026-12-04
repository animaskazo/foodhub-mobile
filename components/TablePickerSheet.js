import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check, ShoppingBag } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from './ScreenHeader';
import { getMyStore, fmtMoney } from '../lib/store';
import { getPosTables } from '../lib/pos';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { ACCENT_BLUE } from '../lib/colors';
import { BUTTON_RADIUS } from '../lib/buttonTheme';

// Texto corto para el distintivo de la mesa: "Mesa 12" → "12", "Terraza" → "TE".
const tableBadge = name => String(name || '').match(/\d+/)?.[0] ?? String(name || '?').slice(0, 2).toUpperCase();

const elapsed = iso => {
  if (!iso) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'recién abierta';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `hace ${hours} h ${rest} min` : `hace ${hours} h`;
};

const FREE_LABELS = { cleaning: 'En limpieza', reserved: 'Reservada' };

function Row({ selected, onPress, badge, icon, title, subtitle, amount, last, accessibilityLabel }) {
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={accessibilityLabel}
    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
    <View style={[styles.badge, selected && styles.badgeSelected]}>
      {icon || <Text style={[styles.badgeText, selected && styles.badgeTextSelected]} numberOfLines={1} adjustsFontSizeToFit>{badge}</Text>}
    </View>
    <View style={[styles.rowBody, !last && styles.rowDivider]}>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.rowSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {amount != null ? <Text style={styles.amount}>{fmtMoney(amount)}</Text> : null}
      <View style={styles.checkSlot}>{selected ? <Check size={20} color={ACCENT_BLUE} strokeWidth={2.5} /> : null}</View>
    </View>
  </Pressable>;
}

export default function TablePickerSheet({ visible, selectedTableId, onSelect, onClose }) {
  const [tables, setTables] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const { branchIds } = await getMyStore();
      setTables(await getPosTables(branchIds?.[0]));
    } catch {
      setError('No se pudieron cargar las mesas.');
    }
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    const task = setTimeout(() => load(), 0);
    return () => clearTimeout(task);
  }, [visible, load]);

  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const { open, free, openTotal } = useMemo(() => {
    const list = tables || [];
    const withOrders = list.filter(table => table.openOrders.length > 0);
    return {
      open: withOrders,
      free: list.filter(table => table.openOrders.length === 0),
      openTotal: withOrders.reduce((sum, table) => sum + table.total, 0),
    };
  }, [tables]);

  // El padre decide si cierra: puede pedir confirmación sobre esta misma hoja.
  const choose = table => {
    Haptics.selectionAsync().catch(() => {});
    onSelect(table);
  };

  const summary = !tables ? ' '
    : open.length ? `${open.length} ${open.length === 1 ? 'cuenta abierta' : 'cuentas abiertas'} · ${fmtMoney(openTotal)} por cobrar`
    : tables.length ? 'Todas las mesas están libres' : ' ';

  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    <View style={styles.container}>
      <ScreenHeader title="Elegir mesa" onClose={onClose} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        <Text style={styles.summary} accessibilityLiveRegion="polite">{summary}</Text>

        <View style={styles.group}>
          <Row selected={!selectedTableId} onPress={() => choose(null)} last
            icon={<ShoppingBag size={18} color={!selectedTableId ? '#fff' : '#111'} />}
            title="Venta directa" subtitle="Cobrar sin asignar una mesa"
            accessibilityLabel="Venta directa, sin asignar una mesa" />
        </View>

        {error ? <View style={styles.message}>
          <Text style={styles.error}>{error}</Text>
          <Pressable onPress={load} accessibilityRole="button" style={({ pressed }) => [styles.retry, pressed && styles.retryPressed]}>
            <Text style={styles.retryText}>Reintentar</Text>
          </Pressable>
        </View> : !tables ? <View style={styles.group}>
          {[0, 1, 2].map(index => <View key={index} style={styles.row} accessibilityElementsHidden>
            <View style={styles.badge} /><View style={[styles.rowBody, index < 2 && styles.rowDivider]}><View style={styles.skeletonLine} /></View>
          </View>)}
        </View> : <>
          {open.length > 0 && <>
            <Text style={styles.section}>Con cuenta abierta</Text>
            <View style={styles.group}>
              {open.map((table, index) => {
                const orders = table.openOrders.length;
                const detail = `${orders} ${orders === 1 ? 'pedido' : 'pedidos'}${table.openedAt ? ` · ${elapsed(table.openedAt)}` : ''}`;
                return <Row key={table.id} selected={table.id === selectedTableId} onPress={() => choose(table)} last={index === open.length - 1}
                  badge={tableBadge(table.name)} title={table.name} subtitle={detail} amount={table.total}
                  accessibilityLabel={`${table.name}, ${detail}, ${fmtMoney(table.total)} por cobrar`} />;
              })}
            </View>
          </>}
          {free.length > 0 && <>
            <Text style={styles.section}>Libres</Text>
            <View style={styles.group}>
              {free.map((table, index) => {
                const detail = FREE_LABELS[table.status] || 'Disponible';
                return <Row key={table.id} selected={table.id === selectedTableId} onPress={() => choose(table)} last={index === free.length - 1}
                  badge={tableBadge(table.name)} title={table.name} subtitle={detail}
                  accessibilityLabel={`${table.name}, ${detail}`} />;
              })}
            </View>
          </>}
          {tables.length === 0 && <View style={styles.message}>
            <Text style={styles.emptyTitle}>No hay mesas configuradas</Text>
            <Text style={styles.emptyText}>Créalas en el POS web. Mientras tanto, puedes seguir con una venta directa.</Text>
          </View>}
        </>}
      </ScrollView>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  summary: { color: '#6E6E73', fontSize: 14, lineHeight: 19, marginTop: 14, marginBottom: 14, marginHorizontal: 4, fontVariant: ['tabular-nums'] },
  section: { color: '#6E6E73', fontSize: 13, fontWeight: '600', letterSpacing: 0.2, textTransform: 'uppercase', marginTop: 26, marginBottom: 8, marginHorizontal: 4 },
  group: { backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingLeft: 14, backgroundColor: '#fff' },
  rowPressed: { backgroundColor: '#EDEDEA' },
  badge: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F1EE', alignItems: 'center', justifyContent: 'center' },
  badgeSelected: { backgroundColor: ACCENT_BLUE },
  badgeText: { color: '#111', fontSize: 15, fontWeight: '700', letterSpacing: -0.2, fontVariant: ['tabular-nums'], paddingHorizontal: 4 },
  badgeTextSelected: { color: '#fff' },
  rowBody: { flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', marginLeft: 12, paddingRight: 8, gap: 10 },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  rowText: { flex: 1, minWidth: 0, paddingVertical: 11 },
  rowTitle: { color: '#111', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  rowSubtitle: { color: '#6E6E73', fontSize: 14, marginTop: 2 },
  amount: { color: '#111', fontSize: 17, fontWeight: '600', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  checkSlot: { width: 24, alignItems: 'center' },
  skeletonLine: { flex: 1, height: 14, marginRight: 80, borderRadius: 7, backgroundColor: '#EFEFEC' },
  message: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 24, gap: 10 },
  error: { color: '#C62828', fontSize: 15, textAlign: 'center' },
  retry: { minHeight: 44, paddingHorizontal: 20, borderRadius: BUTTON_RADIUS, backgroundColor: '#111', justifyContent: 'center' },
  retryPressed: { opacity: 0.7 },
  retryText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  emptyTitle: { color: '#111', fontSize: 17, fontWeight: '600' },
  emptyText: { color: '#6E6E73', fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
