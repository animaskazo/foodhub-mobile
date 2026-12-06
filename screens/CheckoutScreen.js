import { SCREEN_BACKGROUND } from '../lib/surfaces';
import CouponSheet from '../components/CouponSheet';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import ScreenHeader from '../components/ScreenHeader';
import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Keyboard,
  TextInput,
  useWindowDimensions,
} from 'react-native';
import { ACCENT_BLUE } from '../lib/colors';
import { ShoppingBag, Store, Truck, Banknote, CreditCard, Landmark, Check, Ticket, X, Lock } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fmtMoney } from '../lib/store';
import { suggestedTip } from '../lib/tips';

const DISPATCH = [
  { id: 'pickup', label: 'Retiro', Icon: ShoppingBag },
  { id: 'local', label: 'Local', Icon: Store },
  // Bloqueado hasta implementar el envío (flota propia / Uber Direct).
  { id: 'delivery', label: 'Delivery', Icon: Truck, locked: true, note: 'Pronto' },
];

function ChoiceGroup({ title, options, selected, onSelect, busy, last = false }) {
  return <View style={{ marginBottom: last ? 0 : 20 }}>
      <Text style={styles.section}>{title}</Text>
      <View style={styles.methods}>
        {options.map(({ id, label, Icon, locked, note }) => {
          const active = selected === id && !locked;
          return (
            <TouchableOpacity
              key={id}
              onPress={() => onSelect(id)}
              disabled={busy || locked}
              hitSlop={4}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ checked: active, disabled: busy || locked }}
              accessibilityLabel={locked ? `${label}, ${note ? `${note.toLowerCase()}, ` : ''}no disponible` : label}
              style={[styles.method, active && styles.methodActive, locked && styles.methodLocked]}
            >
              <View
                style={[styles.check, active && styles.checkActive, locked && styles.checkLocked]}
                pointerEvents="none"
              >
                {locked ? <Lock size={11} color="#8E8E93" strokeWidth={2.5} />
                  : <Check size={12} color={active ? ACCENT_BLUE : '#C7C7CC'} strokeWidth={3} />}
              </View>
              <Icon size={22} color={active ? '#fff' : locked ? '#8E8E93' : '#000'} />
              <Text style={[styles.methodText, active && styles.methodTextActive, locked && styles.methodTextLocked]}>
                {label}
              </Text>
              {locked && note ? <Text style={styles.methodNote}>{note}</Text> : null}
            </TouchableOpacity>
          );
        })}
      </View>
  </View>;
}

// Propina de la cuenta de mesa: 10% sugerido y preseleccionado; se puede
// quitar o cambiar por otro monto. Un toque elige, como el medio de pago.
function TipGroup({ mode, onMode, suggested, custom, onCustom, busy, inputRef, error }) {
  const options = [
    { id: 'none', label: 'Sin propina', detail: fmtMoney(0) },
    { id: 'suggested', label: '10%', detail: fmtMoney(suggested) },
    { id: 'custom', label: 'Otro monto', detail: mode === 'custom' && custom ? fmtMoney(Number(custom)) : 'Ingresar' },
  ];
  return <View style={{ marginBottom: 20 }}>
    <Text style={styles.section}>Propina</Text>
    <View style={styles.methods}>
      {options.map(({ id, label, detail }) => {
        const active = mode === id;
        return <TouchableOpacity key={id} onPress={() => onMode(id)} disabled={busy} hitSlop={4} activeOpacity={0.7}
          accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={`${label}, ${detail}`}
          style={[styles.method, styles.tipOption, active && styles.methodActive]}>
          <Text style={[styles.tipLabel, active && styles.methodTextActive]}>{label}</Text>
          <Text style={[styles.tipDetail, active && styles.tipDetailActive]}>{detail}</Text>
        </TouchableOpacity>;
      })}
    </View>
    {mode === 'custom' && <View style={styles.tipInputRow}>
      <Text style={styles.tipCurrency}>$</Text>
      <TextInput ref={inputRef} value={custom} onChangeText={text => onCustom(text.replace(/\D/g, '').slice(0, 7))}
        placeholder="0" placeholderTextColor="#A1A1A6" keyboardType="number-pad" returnKeyType="done" autoFocus
        editable={!busy} style={styles.tipInput} accessibilityLabel="Monto de la propina" />
    </View>}
    {error ? <Text style={styles.tipError} accessibilityLiveRegion="polite">{error}</Text> : null}
  </View>;
}

const METHODS = [
  { id: 'cash', label: 'Efectivo', Icon: Banknote },
  { id: 'card', label: 'Tarjeta', Icon: CreditCard },
  { id: 'transfer', label: 'Transferencia', Icon: Landmark },
];

// Cobro (§16): una pregunta, una respuesta — ¿cuánto y cómo se paga?
// El monto es lo más importante: grande, centrado verticalmente,
// sin fondo oscuro. Detalle (subtotal/IVA), método y confirmación
// debajo en superficies neutras.
export default function CheckoutScreen({
  lines,
  method,
  onMethod,
  onConfirm,
  confirming,
  onBack,
  onCancel,
  discount = 0,
  couponCode = null,
  onApplyCoupon,
  onRemoveCoupon,
  couponMinTotal = 0,
  // Cobro de cuenta de mesa: sin cupón, despacho fijo y total de la cuenta.
  hideCoupon = false,
  hideDispatch = false,
  totalOverride,
  // Solo cuentas de mesa: ofrece propina y la entrega en onConfirm({ tip }).
  tipEnabled = false,
  error = '',
  dispatch,
  onDispatch,
}) {
  const [couponOpen, setCouponOpen] = useState(false);
  const insets = useSafeAreaInsets();
  // En pantallas angostas (iPhone SE) el botón usa una etiqueta corta.
  const compact = useWindowDimensions().width < 380;
  const busy = confirming;
  const linesTotal = lines.reduce((acc, l) => acc + l.price * l.qty, 0);
  const total = totalOverride ?? Math.max(0, linesTotal - Math.round(Number(discount) || 0));
  const count = lines.reduce((acc, l) => acc + l.qty, 0);
  const [tipMode, setTipMode] = useState('suggested');
  const [customTip, setCustomTip] = useState('');
  const tipInput = useRef(null);
  const suggested = suggestedTip(total);
  const tip = !tipEnabled ? 0 : tipMode === 'suggested' ? suggested : tipMode === 'custom' ? Number(customTip) || 0 : 0;
  // Evita errores de tipeo: la propina no puede superar el consumo.
  const tipError = tipEnabled && tipMode === 'custom' && tip > total ? 'La propina no puede superar el consumo.' : '';
  const charged = total + tip;


  const paymentDisabled = busy || !dispatch || !method || (!!couponCode && discount <= 0) || !!tipError;

  const handleTipMode = (id) => {
    if (id === tipMode) { if (id === 'custom') tipInput.current?.focus(); return; }
    Haptics.selectionAsync().catch(() => {});
    if (id !== 'custom') Keyboard.dismiss();
    setTipMode(id);
  };

  const handleDispatch = (id) => {
    if (id === dispatch || DISPATCH.find(option => option.id === id)?.locked) return;
    Haptics.selectionAsync().catch(() => {});
    onDispatch(id);
  };

  const handleMethod = (id) => {
    if (id === method) return;
    Haptics.selectionAsync().catch(() => {});
    onMethod(id);
  };

  const handleConfirm = () => {
    if (paymentDisabled) return;
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onConfirm({ tip });
  };

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 12) }]}>

      <ScreenHeader title="Cobrar" onBack={onBack} backDisabled={busy} style={{ marginHorizontal: -20 }} action={!hideCoupon && (
<TouchableOpacity style={[styles.back, couponCode && styles.couponSelected]} disabled={busy}
          onPress={() => { Keyboard.dismiss(); setCouponOpen(true); }}
          accessibilityRole="button" accessibilityLabel={couponOpen ? 'Cerrar ingreso de cupón' : couponCode ? `Gestionar cupón ${couponCode}` : 'Agregar cupón'}
          accessibilityState={{ expanded: couponOpen, disabled: busy }}>
          {couponOpen ? <X size={20} color={couponCode ? '#fff' : '#111'} /> : <Ticket size={20} color={couponCode ? '#fff' : '#111'} />}
        </TouchableOpacity>
      )} />


      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <View style={styles.hero}>
        <Text style={styles.heroLabel}>Total a cobrar</Text>
        {discount > 0 && <Text style={styles.originalTotal}>{fmtMoney(linesTotal)}</Text>}
        <Text style={styles.heroTotal}>{fmtMoney(charged)}</Text>
        <Text style={styles.heroSub}>
          {count} {count === 1 ? 'producto' : 'productos'}{tip > 0 ? ` · Consumo ${fmtMoney(total)} + propina ${fmtMoney(tip)}` : ''}
        </Text>
      </View>

      {/* Opciones abajo, cerca de Confirmar: el pulgar las alcanza y el monto
          queda solo, centrado en el espacio libre de arriba. */}
      <View style={styles.options}>
      {!hideCoupon && couponCode ? <View style={styles.couponCard} accessibilityLiveRegion="polite">
        <View style={styles.appliedCoupon}>
          <Ticket size={18} color="#111" />
          <View style={styles.couponIdentity}>
            <Text style={styles.couponTitle}>{couponCode}</Text>
            <Text style={styles.couponHint}>{discount > 0 ? 'Aplicado' : `Compra mínima: ${fmtMoney(couponMinTotal)}`}</Text>
          </View>
          <Text style={styles.discountValue}>{discount > 0 ? `−${fmtMoney(discount)}` : fmtMoney(0)}</Text>
          <TouchableOpacity disabled={busy} style={styles.removeCoupon} accessibilityRole="button" accessibilityLabel={`Quitar cupón ${couponCode}`}
            onPress={() => { onRemoveCoupon?.(); }}><X size={18} color="#6E6E73" /></TouchableOpacity>
        </View>
      </View> : null}

      {!hideDispatch && <ChoiceGroup title="Tipo de despacho" options={DISPATCH} selected={dispatch} onSelect={handleDispatch} busy={busy} />}
      {tipEnabled && <TipGroup mode={tipMode} onMode={handleTipMode} suggested={suggested} custom={customTip}
        onCustom={setCustomTip} busy={busy} inputRef={tipInput} error={tipError} />}
      <ChoiceGroup title="Medio de pago" options={METHODS} selected={method} onSelect={handleMethod} busy={busy} last />
      </View>
      </ScrollView>

      <View style={styles.footer}>
      {error ? <Text style={styles.couponError} accessibilityLiveRegion="polite">{error}</Text> : null}
      <View style={styles.footerActions}>
      <TouchableOpacity style={styles.cancel} onPress={onCancel} disabled={busy}
        accessibilityRole="button" accessibilityLabel="Cancelar cobro y seguir vendiendo">
        <Text style={styles.cancelText}>Cancelar</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.pay, paymentDisabled && styles.payDisabled]}
        onPress={handleConfirm}
        activeOpacity={0.7}
        disabled={paymentDisabled}
        accessibilityState={{ disabled: paymentDisabled, busy: confirming }}
        accessibilityRole="button"
        accessibilityLabel={`Confirmar pago de ${fmtMoney(charged)}`}
      >
        {confirming ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.payText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{compact ? 'Pagar' : 'Confirmar pago'} · {fmtMoney(charged)}</Text>
        )}
      </TouchableOpacity>
      </View>
      </View>

      {!hideCoupon && couponOpen && <CouponSheet initialCode={couponCode || ''} onClose={() => setCouponOpen(false)} onApply={onApplyCoupon} />}

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: SCREEN_BACKGROUND,
    padding: 20,
    paddingTop: 0,
    paddingBottom: 0,
  },
  header: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  body: { flex: 1, minHeight: 0 },
  // El monto ocupa el espacio libre y se centra; las opciones quedan al fondo.
  bodyContent: { flexGrow: 1, paddingBottom: 4 },
  options: { paddingTop: 8 },
  customerDock: { flexShrink: 0, paddingTop: 8, backgroundColor: SCREEN_BACKGROUND },
  customerCard: { backgroundColor: '#fff', borderRadius: 24, padding: 16 },
  footer: { paddingTop: 16 },
  footerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  customerSection: { flexShrink: 0 },
  customerHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, marginBottom: 8, gap: 8 },
  customerTitleRow: { flex: 1, flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8 },
  customerTitle: { fontSize: 17, fontWeight: '600', color: '#111' },
  hideKeyboard: { minHeight: 44, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: BUTTON_RADIUS, backgroundColor: '#E9E9E6' },
  hideKeyboardHidden: { opacity: 0 },
  optional: { fontSize: 12, color: '#8E8E93' },
  customerFields: { gap: 12 },
  customerInput: { minHeight: 56, borderRadius: 28, borderWidth: 1, borderColor: '#E2E5EA', backgroundColor: '#fff', paddingHorizontal: 20, paddingVertical: 14, color: '#000', fontSize: 16 },
  customerInputFilled: { backgroundColor: '#F5F5F3' },
  customerInputFocused: { borderColor: '#8E8E93' },
  modalOverlay: { flex: 1, backgroundColor: '#0006', justifyContent: 'flex-end', alignItems: 'center' },
  couponSheet: { width: '100%', maxWidth: 500, maxHeight: '90%', borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: SCREEN_BACKGROUND, padding: 20 },
  modalHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  modalTitle: { flex: 1, fontSize: 22, lineHeight: 28, fontWeight: '800', color: '#111' },
  modalDescription: { fontSize: 14, lineHeight: 20, color: '#6E6E73', marginTop: 4, marginBottom: 12 },
  modalErrorSlot: { minHeight: 44 },
  couponSelected: { backgroundColor: '#000' },
  originalTotal: { fontSize: 18, lineHeight: 24, color: '#8E8E93', textDecorationLine: 'line-through', marginTop: 8 },
  couponCard: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 16 },
  couponTitle: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#111' },
  couponInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  couponInput: { flex: 1, minWidth: 0, minHeight: 48, backgroundColor: SCREEN_BACKGROUND, borderRadius: 12, paddingHorizontal: 12, fontSize: 15, color: '#111' },
  couponApply: { borderRadius: BUTTON_RADIUS,  minHeight: 48, paddingHorizontal: 16,  backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  couponApplyText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  couponError: { fontSize: 13, lineHeight: 18, color: '#B42318', marginBottom: 12 },
  appliedCoupon: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  couponIdentity: { flex: 1, minWidth: 0 },
  couponHint: { fontSize: 12, lineHeight: 18, color: '#6E6E73', marginTop: 2 },
  discountValue: { fontSize: 15, fontWeight: '700', color: '#111' },
  removeCoupon: { borderRadius: BUTTON_RADIUS,  width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  back: { borderRadius: BUTTON_RADIUS,
    width: 44,
    height: 44,

    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 17, fontWeight: '700', color: '#000' },
  // Sin superficie oscura: el número respira sobre el fondo agrupado
  // y se centra en el espacio libre (§15: display grande, tracking
  // negativo y leading apretado).
  hero: {
    flex: 1,
    minHeight: 184,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  heroLabel: { fontSize: 15, fontWeight: '500', color: '#6E6E73' },
  heroTotal: {
    color: '#000',
    fontSize: 48,
    fontWeight: '700',
    letterSpacing: -1.5,
    lineHeight: 58,
    marginTop: 4,
  },
  heroSub: { color: '#8E8E93', fontSize: 13, fontWeight: '600', marginTop: 6 },
  heroTax: { color: '#8E8E93', fontSize: 13, fontWeight: '500', marginTop: 2 },
  section: { fontSize: 18, fontWeight: '600', color: '#111', marginBottom: 12 },
  caption: { fontSize: 13, color: '#8E8E93', marginBottom: 10 },
  methods: { flexDirection: 'row', gap: 10 },
  // Objetivos táctiles amplios con feedback instantáneo (§1, §10).
  method: { borderRadius: 16,
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',

    paddingVertical: 24,
    alignItems: 'center',
    gap: 8,
  },
  methodActive: { backgroundColor: ACCENT_BLUE, borderColor: ACCENT_BLUE },
  // Check chiquito en la esquina: lleno cuando está seleccionado.
  check: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#EFEFF2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkActive: { backgroundColor: '#fff' },
  methodText: { fontSize: 12, fontWeight: '700', color: '#000' },
  methodLocked: { backgroundColor: '#F2F2F0' },
  checkLocked: { backgroundColor: 'transparent', borderColor: 'transparent' },
  methodTextLocked: { color: '#8E8E93' },
  methodNote: { fontSize: 11, fontWeight: '500', color: '#8E8E93', marginTop: -2 },
  methodTextActive: { color: '#fff' },
  tipOption: { paddingVertical: 16, gap: 4 },
  tipLabel: { fontSize: 15, fontWeight: '700', color: '#000' },
  tipDetail: { fontSize: 13, color: '#6E6E73', fontVariant: ['tabular-nums'] },
  tipDetailActive: { color: 'rgba(255, 255, 255, 0.85)' },
  tipInputRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, minHeight: 52, borderRadius: 16, backgroundColor: '#fff', paddingHorizontal: 16 },
  tipCurrency: { fontSize: 20, fontWeight: '600', color: '#111' },
  tipInput: { flex: 1, minHeight: 52, fontSize: 20, fontWeight: '600', color: '#111', padding: 0, fontVariant: ['tabular-nums'] },
  tipError: { fontSize: 13, lineHeight: 18, color: '#B42318', marginTop: 8 },
  // Acción primaria flotante en jerarquía (§12): sombra que la
  // separa del contenido; háptico al confirmar (§13).
  pay: { borderRadius: BUTTON_RADIUS,
    backgroundColor: '#000',

    minHeight: 52,
    flex: 1,
    minWidth: 0,
    flexShrink: 0,
    paddingHorizontal: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  payDisabled: { opacity: 0.5 },
  payText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  // Acción secundaria: superficie neutra, no compite con Confirmar.
  cancel: { borderRadius: BUTTON_RADIUS,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',

    minHeight: 52,
    paddingHorizontal: 20,
    flexShrink: 0,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { color: '#000', fontWeight: '600', fontSize: 16 },
});
