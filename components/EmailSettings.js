import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from './ScreenHeader';
import { emailSettingsOf, peekMyStore, saveEmailSettings } from '../lib/store';
import { SCREEN_BACKGROUND } from '../lib/surfaces';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Fila con interruptor, al estilo de Ajustes de iOS: el cambio se guarda al instante.
function ToggleRow({ title, value, onChange, disabled, last }) {
  return <View style={[styles.row, !last && styles.divider]}>
    <Text style={[styles.rowTitle, styles.toggleTitle]}>{title}</Text>
    <Switch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={title} />
  </View>;
}

// Configuración → Correos. Aplica a las ventas cobradas desde la app.
export default function EmailSettings({ onBack }) {
  const store = peekMyStore();
  const org = store?.org || {};
  const ownerEmail = org.email || 'el correo del dueño';
  const [prefs, setPrefs] = useState(() => emailSettingsOf(org));
  const [destination, setDestination] = useState(prefs.sale_notification_to || '');
  const [error, setError] = useState('');
  const [destinationError, setDestinationError] = useState('');
  const saving = useRef(Promise.resolve());

  // Guardado optimista y en orden: si falla, vuelve al valor anterior.
  const persist = patch => {
    const previous = prefs;
    setPrefs(current => ({ ...current, ...patch }));
    setError('');
    saving.current = saving.current.then(async () => {
      try {
        const saved = await saveEmailSettings(patch);
        setPrefs(saved);
        if ('sale_notification_to' in patch) setDestination(saved.sale_notification_to || '');
      } catch (err) {
        setPrefs(previous);
        setError(err.message);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
    });
  };

  const toggle = (key, value) => {
    Haptics.selectionAsync().catch(() => {});
    persist({ [key]: value });
  };

  const saveDestination = () => {
    const value = destination.trim();
    if ((prefs.sale_notification_to || '') === value) { setDestinationError(''); return; }
    if (value && !EMAIL.test(value)) { setDestinationError('Revisa el formato del correo.'); return; }
    setDestinationError('');
    persist({ sale_notification_to: value || null });
  };

  return <View style={styles.container}>
    <ScreenHeader title="Correos" onBack={onBack} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}

      <Text style={styles.section} accessibilityRole="header">Aviso al negocio</Text>
      <View style={styles.group}>
        <ToggleRow title="Aviso de cada venta" value={prefs.sale_notification} onChange={value => toggle('sale_notification', value)}
          last={!prefs.sale_notification} />
        {prefs.sale_notification && <View style={styles.row}>
          <Text style={styles.rowTitle}>Enviar a</Text>
          <TextInput value={destination} onChangeText={text => { setDestination(text); if (destinationError) setDestinationError(''); }}
            onBlur={saveDestination} onSubmitEditing={saveDestination} placeholder={ownerEmail} placeholderTextColor="#A1A1A6"
            style={styles.input} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email"
            returnKeyType="done" maxLength={254} accessibilityLabel="Correo que recibe el aviso de ventas" />
        </View>}
      </View>
      {destinationError ? <Text style={[styles.footer, styles.footerError]}>{destinationError}</Text>
        : <Text style={styles.footer}>
          {prefs.sale_notification
            ? `Recibes el detalle de cada venta unos 5 minutos después de cobrarla. Si dejas el destino vacío, llega a ${ownerEmail}.`
            : 'No recibirás correos por las ventas cobradas en la app.'}
        </Text>}

      <Text style={styles.section} accessibilityRole="header">Correos al cliente</Text>
      <View style={styles.group}>
        <ToggleRow title="Confirmación de pedido" value={prefs.customer_receipt} onChange={value => toggle('customer_receipt', value)} />
        <ToggleRow title="Pedido listo" value={prefs.order_ready} onChange={value => toggle('order_ready', value)} last />
      </View>
      <Text style={styles.footer}>
        {prefs.customer_receipt || prefs.order_ready
          ? 'Se envían al correo que el cliente deje en "Venta confirmada". "Pedido listo" llega cuando marcas el pedido como listo.'
          : 'Con ambos apagados, "Venta confirmada" ya no pide el correo del cliente.'}
      </Text>

      <Text style={styles.note}>Estas opciones aplican a las ventas cobradas desde la app. La tienda online y el POS web mantienen su configuración.</Text>
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 },
  section: { color: '#6E6E73', fontSize: 13, fontWeight: '600', letterSpacing: 0.2, textTransform: 'uppercase', marginTop: 24, marginBottom: 8, marginHorizontal: 4 },
  group: { backgroundColor: '#fff', borderRadius: 18, paddingLeft: 16, overflow: 'hidden' },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 16 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  rowTitle: { fontSize: 17, color: '#111', letterSpacing: -0.3, flexShrink: 0 },
  toggleTitle: { flex: 1, flexShrink: 1 },
  input: { flex: 1, minHeight: 52, fontSize: 17, color: '#111', textAlign: 'right', padding: 0 },
  footer: { color: '#6E6E73', fontSize: 13, lineHeight: 18, marginTop: 8, marginHorizontal: 16 },
  footerError: { color: '#C62828' },
  error: { color: '#C62828', fontSize: 14, lineHeight: 19, marginTop: 12, marginHorizontal: 4 },
  note: { color: '#8E8E93', fontSize: 13, lineHeight: 18, marginTop: 32, marginHorizontal: 16, textAlign: 'center' },
});
