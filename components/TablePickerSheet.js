import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check, ChevronRight, Monitor, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { getMyStore, fmtMoney } from '../lib/store';
import { getPosTableZones, getPosTables } from '../lib/pos';

export default function TablePickerSheet({ visible, selectedTableId, onSelect, onClose }) {
  const [tables, setTables] = useState([]);
  const [zones, setZones] = useState([]);
  const [zoneId, setZoneId] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const { branchIds } = await getMyStore();
      const branchId = branchIds?.[0];
      const [nextTables, nextZones] = await Promise.all([getPosTables(branchId), getPosTableZones(branchId)]);
      setTables(nextTables); setZones(nextZones);
      setZoneId(current => current !== 'all' && !nextZones.some(zone => zone.id === current) ? 'all' : current);
    } catch {
      setError('No se pudieron cargar las mesas.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    const task = setTimeout(() => load(), 0);
    return () => clearTimeout(task);
  }, [visible, load]);
  const filtered = useMemo(() => zoneId === 'all' ? tables : tables.filter(table => table.zone_id === zoneId), [tables, zoneId]);

  const choose = table => {
    Haptics.selectionAsync().catch(() => {});
    onSelect(table);
    onClose();
  };

  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    <View style={styles.container}>
      <View style={styles.header}>
        <View><Text style={styles.title}>Seleccionar mesa</Text><Text style={styles.subtitle}>Cambia de mesa cuando quieras</Text></View>
        <Pressable onPress={onClose} hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Cerrar selector de mesas"><X size={22} color="#1C1C1E" /></Pressable>
      </View>
      <Pressable style={[styles.direct, !selectedTableId && styles.directActive]} onPress={() => choose(null)} accessibilityRole="button" accessibilityState={{ selected: !selectedTableId }}>
        <View><Text style={styles.rowTitle}>Venta directa</Text><Text style={styles.rowSubtitle}>Sin asignar a una mesa</Text></View>
        {!selectedTableId ? <Check size={20} color="#111" /> : <ChevronRight size={19} color="#8E8E93" />}
      </Pressable>
      {!!zones.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {[{ id: 'all', name: 'Todas' }, ...zones].map(zone => <Pressable key={zone.id} onPress={() => setZoneId(zone.id)} style={[styles.filter, zoneId === zone.id && styles.filterOn]} accessibilityRole="tab" accessibilityState={{ selected: zoneId === zone.id }}>
          <Text style={[styles.filterText, zoneId === zone.id && styles.filterTextOn]}>{zone.name}</Text>
        </Pressable>)}
      </ScrollView>}
      {loading ? <View style={styles.center}><ActivityIndicator color="#111" /></View> : error ? <Pressable onPress={load} style={styles.center}><Text style={styles.error}>{error} Toca para reintentar.</Text></Pressable> :
        <ScrollView style={styles.list} contentContainerStyle={filtered.length ? undefined : styles.center}>
          {filtered.map(table => {
            const occupied = table.openOrders.length > 0;
            const selected = table.id === selectedTableId;
            const statusLabel = occupied ? `${table.openOrders.length} pedido${table.openOrders.length === 1 ? '' : 's'} abierto${table.openOrders.length === 1 ? '' : 's'}`
              : table.status === 'cleaning' ? 'En limpieza' : table.status === 'reserved' ? 'Reservada' : 'Disponible';
            const statusColor = occupied ? '#FF453A' : table.status === 'cleaning' ? '#8E8E93' : table.status === 'reserved' ? '#FF9F0A' : '#30C77A';
            return <Pressable key={table.id} onPress={() => choose(table)} style={[styles.row, selected && styles.rowSelected]} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${table.name}${occupied ? `, cuenta ${fmtMoney(table.total)}` : ', disponible'}`}>
              <View style={styles.rowLeft}><View style={[styles.status, { backgroundColor: statusColor }]} /><View><Text style={[styles.rowTitle, selected && styles.selectedText]}>{table.name}</Text><Text style={styles.rowSubtitle}>{statusLabel}</Text></View></View>
              <View style={styles.rowRight}>{occupied && <Text style={[styles.total, selected && styles.selectedText]}>{fmtMoney(table.total)}</Text>}{selected ? <Check size={20} color="#111" /> : <ChevronRight size={18} color="#C7C7CC" />}</View>
            </Pressable>;
          })}
          {!filtered.length && <View style={styles.empty}><Monitor size={24} color="#9A9AA0" /><Text style={styles.emptyTitle}>No hay mesas configuradas</Text><Text style={styles.rowSubtitle}>Puedes continuar con una venta directa.</Text></View>}
        </ScrollView>}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F7F8' },
  header: { minHeight: 86, paddingHorizontal: 22, paddingTop: 14, paddingBottom: 14, backgroundColor: '#FFF', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E5E5EA', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: '#111114', fontSize: 22, fontWeight: '700', letterSpacing: -0.35 },
  subtitle: { color: '#8E8E93', fontSize: 13, marginTop: 3 },
  close: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F2F2F7', alignItems: 'center', justifyContent: 'center' },
  direct: { paddingHorizontal: 22, paddingVertical: 17, backgroundColor: '#FFF', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E5E5EA', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  directActive: { backgroundColor: '#F2F2F7' },
  filters: { gap: 8, paddingHorizontal: 18, paddingVertical: 13, backgroundColor: '#FFF', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E5E5EA' },
  filter: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, backgroundColor: '#F2F2F7' },
  filterOn: { backgroundColor: '#111' }, filterText: { color: '#53535A', fontSize: 14, fontWeight: '600' }, filterTextOn: { color: '#FFF' },
  list: { flex: 1 }, row: { minHeight: 72, paddingHorizontal: 22, paddingVertical: 13, backgroundColor: '#FFF', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E5E5EA', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowSelected: { backgroundColor: '#F2F2F7' }, rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 }, rowRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  status: { width: 9, height: 9, borderRadius: 5 }, rowTitle: { color: '#25252A', fontSize: 17, fontWeight: '600' }, selectedText: { color: '#111', fontWeight: '700' }, rowSubtitle: { color: '#8E8E93', fontSize: 13, marginTop: 3 }, total: { color: '#C62828', backgroundColor: '#FFE8E7', overflow: 'hidden', borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5, fontSize: 14, fontWeight: '700' },
  center: { flex: 1, minHeight: 160, justifyContent: 'center', alignItems: 'center', padding: 24 }, error: { color: '#C62828', fontSize: 15, textAlign: 'center' }, empty: { alignItems: 'center', gap: 8 }, emptyTitle: { marginTop: 5, color: '#45454B', fontSize: 16, fontWeight: '650' },
});
