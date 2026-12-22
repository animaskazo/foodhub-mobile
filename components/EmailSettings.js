import React, { useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Check, ChevronRight, ShoppingBag, Truck, UtensilsCrossed } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from './ScreenHeader';
import { EMAIL_KINDS, SALE_CHANNELS, channelsSummary, emailSettingsOf, peekMyStore, saveEmailSettings } from '../lib/store';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { ACCENT_BLUE } from '../lib/colors';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CHANNEL_ICONS = { delivery: Truck, pickup: ShoppingBag, local: UtensilsCrossed };

// Fila que abre la lista de canales de un correo, con el resumen a la derecha o debajo.
function EmailRow({ title, channels, onPress, last, stacked }) {
  const summary = channelsSummary(channels);
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}: ${summary}`}
    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
    <View style={[styles.rowBody, !last && styles.divider]}>
      {stacked ? <View style={styles.stack}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDetail}>{summary}</Text>
      </View> : <>
        <Text style={[styles.rowTitle, styles.grow]}>{title}</Text>
        <Text style={styles.rowValue}>{summary}</Text>
      </>}
      <ChevronRight size={18} color="#C4C4C7" />
    </View>
  </Pressable>;
}

// Lista con check de los canales de un correo (patrón de listas de Ajustes).
// El check aparece o se quita recién cuando el servidor confirma; mientras, la fila tocada muestra un spinner.
function ChannelPicker({ title, channels, pending, onToggle, onBack }) {
  return <View style={styles.container}>
    <ScreenHeader variant="sheet" title={title} onBack={onBack} />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.section} accessibilityRole="header">Enviar en</Text>
      <View style={styles.group}>
        {SALE_CHANNELS.map((channel, index) => {
          const Icon = CHANNEL_ICONS[channel.id];
          const on = channels.includes(channel.id);
          const busy = pending === channel.id;
          return <Pressable key={channel.id} onPress={() => onToggle(channel.id)} disabled={!!pending} accessibilityRole="checkbox"
            accessibilityState={{ checked: on, busy, disabled: !!pending && !busy }} accessibilityLabel={`${channel.label}, ${channel.detail}`}
            style={({ pressed }) => [styles.row, styles.rowIcon, pressed && styles.rowPressed]}>
            <View style={styles.iconSlot}><Icon size={20} color="#737373" /></View>
            <View style={[styles.rowBody, styles.tallRow, index < SALE_CHANNELS.length - 1 && styles.divider]}>
              <View style={styles.stack}>
                <Text style={styles.rowTitle}>{channel.label}</Text>
                <Text style={styles.rowDetail}>{channel.detail}</Text>
              </View>
              <View style={styles.checkSlot}>
                {busy ? <ActivityIndicator size="small" color="#8E8E93" />
                  : on ? <Check size={20} color={ACCENT_BLUE} strokeWidth={2.5} /> : null}
              </View>
            </View>
          </Pressable>;
        })}
      </View>
      <Text style={styles.footer}>
        {channels.length ? 'Desmarca todos los canales para apagar este correo.' : 'Sin canales marcados, este correo no se envía.'}
      </Text>
    </ScrollView>
  </View>;
}

// Configuración → Correos. Aplica a las ventas cobradas desde la app.
export default function EmailSettings({ onBack }) {
  const org = peekMyStore()?.org || {};
  const ownerEmail = org.email || 'el correo del dueño';
  const [prefs, setPrefs] = useState(() => emailSettingsOf(org));
  const [destination, setDestination] = useState(prefs.sale_notification_to || '');
  const [error, setError] = useState('');
  const [destinationError, setDestinationError] = useState('');

  // La lista de canales entra desde la derecha, como en Ajustes.
  const { width } = useWindowDimensions();
  const [editing, setEditing] = useState(null);
  const [push] = useState(() => new Animated.Value(0));
  const go = (target, done) => AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
    if (reduced) { push.setValue(target); done?.(); return; }
    Animated.spring(push, { toValue: target, useNativeDriver: true, damping: 30, stiffness: 300, mass: 1 }).start(() => done?.());
  }).catch(() => { push.setValue(target); done?.(); });
  const openKind = key => { setEditing(key); go(1); };
  const closeKind = () => go(0, () => setEditing(null));

  // Guardado confirmado: la fila muestra un spinner hasta que el servidor responde y recién ahí cambia el check.
  // `pending` es el canal (o 'destination') que se está guardando; mientras tanto no se aceptan otros toques.
  const [pending, setPending] = useState(null);
  const persist = async (patch, target) => {
    setPending(target);
    setError('');
    try {
      const saved = await saveEmailSettings(patch);
      setPrefs(saved);
      if ('sale_notification_to' in patch) setDestination(saved.sale_notification_to || '');
      Haptics.selectionAsync().catch(() => {});
    } catch (err) {
      setError(err.message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setPending(null);
    }
  };

  const toggleChannel = (key, channel) => {
    if (pending) return;
    const current = prefs[key] || [];
    const next = current.includes(channel) ? current.filter(c => c !== channel) : [...current, channel];
    persist({ [key]: SALE_CHANNELS.map(c => c.id).filter(id => next.includes(id)) }, channel);
  };

  const saveDestination = () => {
    if (pending) return;
    const value = destination.trim();
    if ((prefs.sale_notification_to || '') === value) { setDestinationError(''); return; }
    if (value && !EMAIL.test(value)) { setDestinationError('Revisa el formato del correo.'); return; }
    setDestinationError('');
    persist({ sale_notification_to: value || null }, 'destination');
  };

  const [notice, receipt, ready, onTheWay] = EMAIL_KINDS;
  const onTheWayOn = (prefs[onTheWay.key] || []).includes('delivery');
  const editingKind = EMAIL_KINDS.find(kind => kind.key === editing);
  const noticeOn = prefs.sale_notification_channels.length > 0;

  return <View style={styles.container}>
    <Animated.View style={[styles.container, { transform: [{ translateX: push.interpolate({ inputRange: [0, 1], outputRange: [0, -width * 0.3] }) }] }]}
      importantForAccessibility={editing ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!editing}>
      <ScreenHeader variant="sheet" title="Correos" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}

        <Text style={styles.section} accessibilityRole="header">Aviso al negocio</Text>
        <View style={styles.group}>
          <EmailRow title={notice.title} channels={prefs[notice.key]} onPress={() => openKind(notice.key)} last={!noticeOn} />
          {noticeOn && <View style={styles.row}>
            <View style={styles.rowBody}>
              <Text style={[styles.rowTitle, styles.noShrink]} numberOfLines={1}>Enviar a</Text>
              <TextInput value={destination} onChangeText={text => { setDestination(text); if (destinationError) setDestinationError(''); }}
                onBlur={saveDestination} onSubmitEditing={saveDestination} placeholder={ownerEmail} placeholderTextColor="#A1A1A6"
                style={styles.input} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email"
                returnKeyType="done" maxLength={254} editable={pending !== 'destination'} accessibilityLabel="Correo que recibe el aviso de ventas" />
              {pending === 'destination' && <ActivityIndicator size="small" color="#8E8E93" />}
            </View>
          </View>}
        </View>
        {destinationError ? <Text style={[styles.footer, styles.footerError]}>{destinationError}</Text>
          : <Text style={styles.footer}>
            {noticeOn ? `Llega unos 5 minutos después de cada cobro. Si dejas el destino vacío, llega a ${ownerEmail}.`
              : 'No recibirás correos por las ventas cobradas en la app.'}
          </Text>}

        <Text style={styles.section} accessibilityRole="header">Correos al cliente</Text>
        <View style={styles.group}>
          <EmailRow title={receipt.title} channels={prefs[receipt.key]} onPress={() => openKind(receipt.key)} stacked />
          <EmailRow title={ready.title} channels={prefs[ready.key]} onPress={() => openKind(ready.key)} stacked />
          {/* Solo delivery: se envía cuando el repartidor toma el pedido. Se guarda al instante. */}
          <View style={styles.row}>
            <View style={[styles.rowBody, styles.tallRow]}>
              <View style={styles.stack}>
                <Text style={styles.rowTitle}>{onTheWay.title}</Text>
                <Text style={styles.rowDetail}>Delivery, cuando el repartidor sale</Text>
              </View>
              {pending === 'on_the_way' ? <ActivityIndicator size="small" color="#8E8E93" /> : null}
              <Switch value={onTheWayOn} disabled={!!pending} accessibilityLabel="Correo de pedido en camino"
                onValueChange={on => persist({ [onTheWay.key]: on ? ['delivery'] : [] }, 'on_the_way')} />
            </View>
          </View>
        </View>
        <Text style={styles.footer}>{'Se envían al correo que deje el cliente al cobrar. En los canales sin correos, «Venta confirmada» no lo pide.'}</Text>

        <Text style={styles.note}>Aplica a las ventas cobradas desde la app.</Text>
      </ScrollView>
    </Animated.View>

    {editingKind && <Animated.View style={[styles.pushed, { transform: [{ translateX: push.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }) }] }]}>
      <ChannelPicker title={editingKind.title} channels={prefs[editingKind.key] || []} pending={pending === 'destination' ? null : pending}
        onToggle={channel => toggleChannel(editingKind.key, channel)} onBack={closeKind} />
    </Animated.View>}
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  pushed: { ...StyleSheet.absoluteFill, backgroundColor: SCREEN_BACKGROUND, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: -4, height: 0 } },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 },
  section: { color: '#6E6E73', fontSize: 13, fontWeight: '600', letterSpacing: 0.2, textTransform: 'uppercase', marginTop: 24, marginBottom: 8, marginHorizontal: 16 },
  group: { backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, backgroundColor: '#fff' },
  rowIcon: { paddingLeft: 16 },
  rowPressed: { backgroundColor: '#EDEDEA' },
  rowBody: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 14 },
  tallRow: { minHeight: 60 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  stack: { flex: 1, paddingVertical: 9, gap: 2 },
  grow: { flex: 1 },
  noShrink: { flexShrink: 0 },
  rowTitle: { fontSize: 17, color: '#111', letterSpacing: -0.3 },
  rowValue: { fontSize: 15, color: '#6E6E73' },
  rowDetail: { fontSize: 13, color: '#6E6E73' },
  iconSlot: { width: 24, alignItems: 'center', marginRight: 14 },
  checkSlot: { width: 24, alignItems: 'center' },
  input: { flex: 1, minHeight: 52, fontSize: 17, color: '#111', textAlign: 'right', padding: 0 },
  footer: { color: '#6E6E73', fontSize: 13, lineHeight: 18, marginTop: 8, marginHorizontal: 16 },
  footerError: { color: '#C62828' },
  error: { color: '#C62828', fontSize: 14, lineHeight: 19, marginTop: 12, marginHorizontal: 16 },
  note: { color: '#8E8E93', fontSize: 13, lineHeight: 18, marginTop: 32, marginHorizontal: 16, textAlign: 'center' },
});
