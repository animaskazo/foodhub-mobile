import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, InputAccessoryView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CircleCheck } from 'lucide-react-native';
import { supabase } from '../lib/supabase';
import { fmtMoney, invalidateOrdersCache, peekMyStore, asksCustomerEmail } from '../lib/store';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import { SCREEN_BACKGROUND } from '../lib/surfaces';

const fields = [
  ['name', 'Nombre', 'default', 'name'],
  ['phone', 'Teléfono', 'phone-pad', 'tel'],
  ['email', 'E-mail', 'email-address', 'email'],
];

export default function SaleReceiptScreen({ order, method, channel = 'pickup', onDone }) {
  // Sin correos al cliente activos en el canal de la venta, no se le pide el e-mail.
  const [asksEmail] = useState(() => asksCustomerEmail(peekMyStore()?.org, channel));
  const visibleFields = asksEmail ? fields : fields.filter(([key]) => key !== 'email');
  const lastField = visibleFields.length - 1;
  const [values, setValues] = useState({ name: '', phone: '', email: '' });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const inputs = useRef([]);
  const lock = useRef(false);
  const insets = useSafeAreaInsets();
  const email = values.email.trim();
  const invalid = !!email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const canSave = !invalid && Object.values(values).some(value => value.trim());

  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  async function finish(skip) {
    if (lock.current || (!skip && !canSave)) return;
    lock.current = true;
    setBusy(true);
    setError('');
    Keyboard.dismiss();
    try {
      const result = await supabase.rpc('finish_mobile_pos_sale', {
        sale: order.id, client_name: skip ? null : values.name.trim() || null,
        phone: skip ? null : values.phone.trim() || null, email: skip ? null : email || null,
      });
      if (result.error) throw result.error;
      invalidateOrdersCache();
      if (skip) onDone();
      else setSaved(true);
    } catch {
      // Omitir nunca debe atrapar: la venta ya quedó cobrada y registrada.
      if (skip) { invalidateOrdersCache(); onDone(); return; }
      setError('No se pudieron guardar los datos del cliente. La venta ya está cobrada; puedes reintentar u omitir.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (saved) return <View style={[s.screen, s.success, { paddingBottom: Math.max(16, insets.bottom) }]}>
    <View style={s.successMessage}>
      <CircleCheck size={42} color="#168540" />
      <Text accessibilityRole="header" style={s.title}>Datos del cliente guardados</Text>
      <Text style={s.meta}>Pedido #{order.order_number}</Text>
    </View>
    <Pressable accessibilityRole="button" onPress={onDone} style={[s.primary, { flex: 0 }]}>
      <Text style={s.buttonText}>Volver al POS</Text>
    </Pressable>
  </View>;

  return <View style={s.screen}>
    <View collapsable={false} style={s.viewport}>
    <ScrollView style={StyleSheet.absoluteFill} contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false} removeClippedSubviews={false} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={s.content}>
      <View style={s.confirmation}><CircleCheck size={44} color="#389E16" /><Text accessibilityRole="header" style={s.confirmTitle}>Venta confirmada</Text><Text style={s.total}>{fmtMoney(order.total + (order.tip || 0))}</Text><Text style={s.meta}>Pedido {order.order_number || order.id.slice(0, 6)} pagado con {method}</Text>{order.tip > 0 ? <Text style={s.meta}>Incluye {fmtMoney(order.tip)} de propina</Text> : null}</View>
      <View style={s.card}>
        <Text style={s.formTitle}>Ingresa los datos del cliente</Text>
        {visibleFields.map(([key, label, keyboardType, autoComplete], index) => <View key={key} style={s.field}><TextInput
          ref={input => { inputs.current[index] = input; }} placeholder={label} accessibilityLabel={label}
          inputAccessoryViewID={Platform.OS === 'ios' ? 'receipt-keyboard' : undefined}
          style={s.input} value={values[key]} editable={!busy} keyboardType={keyboardType} autoComplete={autoComplete}
          autoCapitalize={key === 'name' ? 'words' : 'none'} autoCorrect={false} maxLength={key === 'phone' ? 30 : 254}
          onChangeText={value => setValues(current => ({ ...current, [key]: value }))}
          onBlur={() => { if (key === 'email') setEmailTouched(true); }}
          returnKeyType={index === lastField ? 'done' : 'next'}
          onSubmitEditing={() => index === lastField ? Keyboard.dismiss() : inputs.current[index + 1]?.focus()} /><Text style={s.optional}>Opcional</Text></View>)}
        {emailTouched && invalid && <Text style={s.validation}>Revisa el formato del correo electrónico.</Text>}
        {!asksEmail && <Text style={s.hint}>No se pide el correo: los correos al cliente están apagados para este canal.</Text>}
      </View>
    </ScrollView>
    </View>
    {!keyboardVisible && <View style={[s.footer, { paddingBottom: Math.max(12, insets.bottom) }]}>
      {error ? <Text accessibilityLiveRegion="polite" style={s.validation}>{error}</Text> : null}
      <View style={s.row}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => finish(true)} style={s.secondary}><Text style={s.secondaryText}>Omitir</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy || !canSave} onPress={() => finish(false)}
          style={[s.primary, (busy || !canSave) && { opacity: 0.45 }]}><Text style={s.buttonText}>{busy ? 'Finalizando…' : 'Guardar cliente'}</Text></Pressable>
      </View>
    </View>}
    {Platform.OS === 'ios' && <InputAccessoryView nativeID="receipt-keyboard" backgroundColor="#F2F2F7">
      <View style={s.toolbar}><Pressable accessibilityRole="button" accessibilityLabel="Ocultar teclado"
        onPress={Keyboard.dismiss} style={s.done}><Text style={s.secondaryText}>Listo</Text></Pressable></View>
    </InputAccessoryView>}
  </View>;
}
const s = StyleSheet.create({
  viewport: { flex: 1, minHeight: 0 },
  confirmation: { alignItems: 'center', gap: 6, paddingBottom: 16 },
  confirmTitle: { fontSize: 21, fontWeight: '700', color: '#111' },
  formTitle: { fontSize: 18, fontWeight: '700', color: '#111', marginBottom: 8 },
  field: { justifyContent: 'center' },
  optional: { position: 'absolute', right: 18, color: '#C8C8C8', fontSize: 12 },
  validation: { color: '#B42318', fontSize: 13 },
  hint: { color: '#6E6E73', fontSize: 13, lineHeight: 18, marginTop: 2, marginHorizontal: 4 },
  success: { padding: 20, paddingTop: 40 },
  successMessage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND }, content: { paddingHorizontal: 18, paddingTop: 40, paddingBottom: 16 },
  total: { fontSize: 34, fontWeight: '700', color: '#000' }, meta: { fontSize: 13, color: '#858585', textAlign: 'center' },
  card: { marginTop: 8, gap: 9 },
  title: { fontSize: 18, fontWeight: '600' }, input: { minHeight: 52, borderRadius: 26, backgroundColor: '#fff', paddingLeft: 18, paddingRight: 82, fontSize: 16, color: '#111' },
  footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 8 }, row: { flexDirection: 'row', gap: 12 },
  primary: { flex: 1, borderRadius: BUTTON_RADIUS, minHeight: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: 'black' },
  secondary: { minHeight: 52, paddingHorizontal: 20, justifyContent: 'center', borderRadius: BUTTON_RADIUS, borderWidth: 1, borderColor: '#E5E5E5', backgroundColor: 'white' }, buttonText: { color: 'white', fontSize: 16, fontWeight: '600' },
  secondaryText: { color: '#111', fontSize: 16, fontWeight: '600' },
  toolbar: { alignItems: 'flex-end', paddingHorizontal: 12 },
  done: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
});
