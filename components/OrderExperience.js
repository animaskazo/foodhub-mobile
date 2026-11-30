import { BUTTON_RADIUS } from '../lib/buttonTheme';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, AppState, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, X } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { updateOrderStatus, STATUS_LABELS } from '../lib/store';
import { canUndoOrderStatus } from '../lib/orderExperience';
import { onExperienceReset } from '../lib/experienceEvents';

const Experience = createContext(null);
export const useOrderExperience = () => useContext(Experience);

export function OrderExperienceProvider({ children }) {
  const [now, setNow] = useState(Date.now);
  const [notice, setNotice] = useState(null);
  const [pending, setPending] = useState({});
  const locks = useRef(new Set());
  const generation = useRef(0);
  const sequence = useRef(0);
  useEffect(() => {
    let timer;
    const start = state => {
      clearInterval(timer);
      if (state === 'active') { setNow(Date.now()); timer = setInterval(() => setNow(Date.now()), 30000); }
    };
    start(AppState.currentState);
    const sub = AppState.addEventListener('change', start);
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
  useEffect(() => onExperienceReset(() => { generation.current += 1; setNotice(null); }), []);
  useEffect(() => {
    if (!notice || notice.error || notice.undoing) return;
    const timer = setTimeout(() => setNotice(current => current?.id === notice.id ? null : current), notice.undo ? 10000 : 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const changeStatus = useCallback(async (order, status, onSaved) => {
    if (locks.current.has(order.id)) throw new Error('Ya se está actualizando este pedido.');
    locks.current.add(order.id);
    setPending(current => ({ ...current, [order.id]: true }));
    const scope = generation.current;
    try {
      const saved = await updateOrderStatus(order, status);
      if (scope !== generation.current) return saved;
      onSaved?.(saved);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setNotice({ id: ++sequence.current, orderId: order.id,
        message: `Pedido ${order.order_number || order.id.slice(0, 6)} · ${STATUS_LABELS[saved.status] || saved.status}`,
        undo: canUndoOrderStatus(order, saved) ? { order: { ...order, ...saved }, status: order.status, onSaved } : null });
      return saved;
    } finally {
      locks.current.delete(order.id);
      setPending(current => { const next = { ...current }; delete next[order.id]; return next; });
    }
  }, []);
  const undo = async () => {
    if (!notice?.undo || notice.undoing || locks.current.has(notice.orderId)) return;
    const current = notice;
    const scope = generation.current;
    locks.current.add(current.orderId);
    setNotice({ ...current, undoing: true, error: false });
    try {
      const saved = await updateOrderStatus(current.undo.order, current.undo.status);
      if (scope !== generation.current) return;
      current.undo.onSaved?.(saved);
      setNotice({ id: ++sequence.current, orderId: saved.id, message: 'Cambio deshecho' });
    } catch (error) {
      if (scope === generation.current) setNotice({ ...current, undoing: false, error: true, message: error.message || 'No se pudo deshacer el cambio.' });
    } finally { locks.current.delete(current.orderId); }
  };
  return <Experience.Provider value={{ now, notice, pending, changeStatus, undo, dismiss: () => setNotice(null) }}>
    {children}
    <OrderStatusNotice floating />
  </Experience.Provider>;
}

export function OrderStatusNotice({ orderId, floating = false, overlay = false }) {
  const experience = useOrderExperience();
  const insets = useSafeAreaInsets();
  if (!experience?.notice || (orderId && experience.notice.orderId !== orderId)) return null;
  const { notice, undo, dismiss } = experience;
  return <View style={[s.notice, floating && [s.floating, { bottom: Math.max(insets.bottom, 0) + 84 }], overlay && s.overlay]}
    accessibilityLiveRegion="polite">
    <Check size={18} color={notice.error ? '#B42318' : '#187A3D'} />
    <Text style={s.message}>{notice.message}</Text>
    {notice.undo && <Pressable onPress={undo} disabled={notice.undoing} style={s.action} accessibilityRole="button" accessibilityLabel="Deshacer cambio de estado">
      {notice.undoing ? <ActivityIndicator color="#111" /> : <Text style={s.actionText}>Deshacer</Text>}
    </Pressable>}
    <Pressable onPress={dismiss} disabled={notice.undoing} style={s.close} accessibilityRole="button" accessibilityLabel="Cerrar aviso"><X size={18} color="#6E6E73" /></Pressable>
  </View>;
}
const s = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E5E5EA', marginBottom: 12 },
  floating: { position: 'absolute', left: 16, right: 16, zIndex: 100, marginBottom: 0, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 10 },
  overlay: { position: 'absolute', left: 16, right: 16, top: 70, zIndex: 100 },
  message: { flex: 1, color: '#111', fontSize: 13, lineHeight: 18 },
  action: { borderRadius: BUTTON_RADIUS,  minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }, actionText: { fontSize: 13, fontWeight: '700', color: '#111' },
  close: { borderRadius: BUTTON_RADIUS,  width: 36, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
