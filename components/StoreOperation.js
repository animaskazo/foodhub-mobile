import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Banknote, Bike, CalendarClock, Check, CreditCard, Store, Truck, Zap } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from './ScreenHeader';
import { Section, ToggleRow, list } from './SettingsList';
import { fetchOperation, saveOperation } from '../lib/operation';
import { operationStatus } from '../lib/operationState';
import { SCREEN_BACKGROUND } from '../lib/surfaces';

const TONE = {
  open: { dot: '#34C759', bg: '#EAF8EE' },
  paused: { dot: '#FF9F0A', bg: '#FFF4E5' },
  closed: { dot: '#FF3B30', bg: '#FDECEC' },
};

// Qué ve hoy el cliente, en una frase: es la respuesta a "¿estoy recibiendo pedidos?".
function StatusCard({ state }) {
  const status = operationStatus(state);
  const tone = TONE[status.tone];
  return <View style={[styles.status, { backgroundColor: tone.bg }]} accessible accessibilityRole="summary"
    accessibilityLabel={`${status.title}. ${status.detail}`} accessibilityLiveRegion="polite">
    <View style={[styles.statusDot, { backgroundColor: tone.dot }]} />
    <View style={styles.statusText}>
      <Text style={styles.statusTitle}>{status.title}</Text>
      <Text style={styles.statusDetail}>{status.detail}</Text>
    </View>
  </View>;
}

// Mensaje que ve el cliente mientras la tienda está cerrada. Se guarda al terminar de escribir.
function ClosedMessage({ value, onSave, last }) {
  const [text, setText] = useState(value);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const commit = async () => {
    if (text.trim() === (value || '').trim()) return;
    setBusy(true);
    try { await onSave(text); setSaved(true); setTimeout(() => setSaved(false), 2000); }
    catch { /* el error se muestra al pie de la sección */ }
    finally { setBusy(false); }
  };
  return <View style={[list.row, styles.messageRow]}>
    <View style={[styles.messageBody, !last && list.divider]}>
      <Text style={styles.messageLabel}>Mensaje para tus clientes</Text>
      <View style={styles.messageLine}>
        <TextInput value={text} onChangeText={setText} onBlur={commit} onSubmitEditing={commit} blurOnSubmit
          placeholder="Ej: Volvemos a las 19:00, ¡gracias!" placeholderTextColor="#AEAEB2" maxLength={140}
          returnKeyType="done" multiline style={styles.messageInput} accessibilityLabel="Mensaje para tus clientes" />
        {busy ? <ActivityIndicator size="small" color="#8E8E93" />
          : saved ? <Check size={18} color="#34C759" strokeWidth={2.5} accessibilityLabel="Guardado" /> : null}
      </View>
    </View>
  </View>;
}

// Operación de la tienda online: interruptores que cambian al instante lo que puede hacer el cliente.
// Cada cambio se guarda solo (sin botón Guardar); si falla, el interruptor vuelve atrás y se explica abajo.
export default function StoreOperation({ organizationId, initial, onChange, onBack }) {
  const [state, setState] = useState(initial || null);
  const [loadError, setLoadError] = useState('');
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null); // { section, message }
  const fetchNow = () => fetchOperation(organizationId).then(next => { setState(next); onChange?.(next); })
    .catch(err => setLoadError(err.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchNow(); }, [organizationId]);
  const load = () => { setLoadError(''); fetchNow(); };

  const toggle = (section, key) => async value => {
    const before = state;
    Haptics.selectionAsync().catch(() => {});
    setError(null);
    setPending(key);
    setState({ ...before, [key]: value });
    try {
      const confirmed = await saveOperation(organizationId, key, value, before);
      setState(confirmed); onChange?.(confirmed);
    } catch (err) {
      setState(before);
      setError({ section, message: err.message });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally { setPending(null); }
  };

  const saveMessage = async text => {
    try {
      const confirmed = await saveOperation(organizationId, 'closedMessage', text, state);
      setState(confirmed); onChange?.(confirmed);
    } catch (err) {
      setError({ section: 'store', message: err.message });
      throw err;
    }
  };

  const footer = (section, text, tone) => (error?.section === section ? { footer: error.message, footerTone: 'error' } : { footer: text, footerTone: tone });
  const uberDetail = state?.uberLocked ? 'No disponible para tu cuenta' : !state?.uberConfigured ? 'Configúralo en el panel web' : null;
  const noPayments = state && !state.localPay && !state.onlinePay;

  return <View style={styles.container}>
    <ScreenHeader variant="sheet" title="Tienda online" onBack={onBack} />
    {!state ? <View style={styles.center}>
      {loadError ? <>
        <Text style={styles.loadError}>{loadError}</Text>
        <Pressable onPress={load} accessibilityRole="button" style={({ pressed }) => [styles.retry, pressed && { opacity: 0.6 }]}>
          <Text style={styles.retryText}>Reintentar</Text>
        </Pressable>
      </> : <ActivityIndicator color="#8E8E93" />}
    </View> : <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets>
      <StatusCard state={state} />

      <Section title="Tienda" {...footer('store', state.open
        ? 'Apágalo para cerrar la tienda online al instante, por ejemplo si se corta la luz o no das abasto.'
        : 'Tus clientes ven este mensaje junto al menú. Vuelve a encenderlo para recibir pedidos.')}>
        <ToggleRow Icon={Store} title="Recibir pedidos" value={state.open} busy={pending === 'open'}
          onChange={toggle('store', 'open')} disabled={!!pending} />
        {!state.open && <ClosedMessage value={state.closedMessage} onSave={saveMessage} />}
      </Section>

      <Section title="Pedidos online" {...footer('orders', '«Para ahora» funciona dentro de tu horario comercial. Los horarios se editan en el panel web.')}>
        <ToggleRow Icon={Zap} title="Para ahora" value={state.instant} busy={pending === 'instant'}
          onChange={toggle('orders', 'instant')} disabled={!!pending || !state.open} />
        <ToggleRow Icon={CalendarClock} title="Programados" detail="Agendar para más tarde" value={state.scheduled} busy={pending === 'scheduled'}
          onChange={toggle('orders', 'scheduled')} disabled={!!pending || !state.open} />
      </Section>

      <Section title="Delivery" {...footer('delivery', 'Las zonas y tarifas de envío se configuran en el panel web.')}>
        <ToggleRow Icon={Bike} title="Delivery propio" value={state.ownDelivery} busy={pending === 'ownDelivery'}
          onChange={toggle('delivery', 'ownDelivery')} disabled={!!pending} />
        <ToggleRow Icon={Truck} title="Uber Direct" detail={uberDetail} value={state.uberDelivery} busy={pending === 'uberDelivery'}
          onChange={toggle('delivery', 'uberDelivery')} disabled={!!pending || (!state.uberDelivery && !!uberDetail)} />
      </Section>

      <Section title="Pagos en la tienda online" {...footer('payments', noPayments
        ? 'Sin métodos de pago, tus clientes no podrán terminar sus pedidos.'
        : 'Los cobros en el punto de venta no cambian.', noPayments ? 'warning' : undefined)}>
        <ToggleRow Icon={Banknote} title="Al retirar o recibir" detail="Efectivo o tarjeta" value={state.localPay} busy={pending === 'localPay'}
          onChange={toggle('payments', 'localPay')} disabled={!!pending} />
        <ToggleRow Icon={CreditCard} title="En línea con Klap" detail={state.onlineAllowed ? null : 'No habilitado para tu cuenta'}
          value={state.onlinePay} busy={pending === 'onlinePay'}
          onChange={toggle('payments', 'onlinePay')} disabled={!!pending || !state.onlineAllowed} />
      </Section>
    </ScrollView>}
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 },
  loadError: { fontSize: 15, color: '#6E6E73', textAlign: 'center' },
  retry: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: '#fff', justifyContent: 'center' },
  retryText: { fontSize: 15, fontWeight: '600', color: '#111' },
  status: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderRadius: 18, padding: 16, marginBottom: 28 },
  statusDot: { width: 12, height: 12, borderRadius: 6, marginTop: 6 },
  statusText: { flex: 1 },
  statusTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700', color: '#111', letterSpacing: -0.4 },
  statusDetail: { fontSize: 15, lineHeight: 20, color: '#3C3C43', marginTop: 2 },
  messageRow: { paddingLeft: 54 },
  messageBody: { flex: 1, paddingVertical: 10, paddingRight: 14 },
  messageLabel: { fontSize: 13, color: '#8E8E93' },
  messageLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  messageInput: { flex: 1, fontSize: 17, color: '#111', paddingVertical: 4, minHeight: 30, letterSpacing: -0.3 },
});
