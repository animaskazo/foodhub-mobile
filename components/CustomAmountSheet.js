import React, { useEffect, useState } from 'react';
import { Animated, Easing, Keyboard, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Delete, Trash2 } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from './ScreenHeader';
import { useReduceMotion } from './PinPad';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { ACCENT_BLUE } from '../lib/colors';
import { BUTTON_PRIMARY, BUTTON_RADIUS } from '../lib/buttonTheme';
import { fmtMoney } from '../lib/store';
import { CUSTOM_AMOUNT_DESCRIPTION_MAX, CUSTOM_AMOUNT_MAX_DIGITS, CUSTOM_AMOUNT_NAME, appendAmountKey } from '../lib/customAmount';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back'];
const ERROR = '#C62828';
const pressSpring = toValue => ({ toValue, useNativeDriver: true, speed: 40, bounciness: 0 }); // críticamente amortiguado

/**
 * Monto libre: cobrar algo que no está en el catálogo. Mismo flujo que el modal «Monto libre» del POS web.
 * - Teclado propio, siempre a mano: cada tecla responde al apoyar el dedo (como el teclado del sistema).
 * - El monto es el campo activo (cursor) mientras no se escribe la descripción.
 * - Pasar el tope de dígitos se avisa en el acto: sacudida + vibración de error (con Reducir movimiento, solo color).
 * Con `line` edita o quita una línea ya agregada; quitar no pide confirmación (se rehace en un toque).
 */
export default function CustomAmountSheet({ visible, line = null, onClose, onConfirm, onDelete }) {
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    {/* key: cada apertura parte del valor de la línea (o vacío) */}
    {visible && <Content key={line?.id || 'new'} line={line} onClose={onClose} onConfirm={onConfirm} onDelete={onDelete} bottom={insets.bottom} />}
  </Modal>;
}

// Cursor como el de iOS; con Reducir movimiento queda fijo.
function Caret({ visible, reduceMotion }) {
  const [blink] = useState(() => new Animated.Value(1));
  useEffect(() => {
    blink.setValue(1);
    if (!visible || reduceMotion) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(500), Animated.timing(blink, { toValue: 0, duration: 1, useNativeDriver: true }),
      Animated.delay(500), Animated.timing(blink, { toValue: 1, duration: 1, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [blink, visible, reduceMotion]);
  return <Animated.View style={[s.caret, { opacity: visible ? blink : 0 }]} />;
}

function Key({ label, onPressIn, accessibilityLabel }) {
  // Sin demora de pulsación: el dígito entra al apoyar el dedo, no al soltar.
  return <Pressable onPressIn={onPressIn} delayPressIn={0} unstable_pressDelay={0}
    accessibilityRole="keyboardkey" accessibilityLabel={accessibilityLabel || label}
    style={({ pressed }) => [s.key, s.digitKey, pressed && s.keyPressed]}>
    <Text style={s.digit} maxFontSizeMultiplier={1.25}>{label}</Text>
  </Pressable>;
}

function Content({ line, onClose, onConfirm, onDelete, bottom }) {
  const editing = !!line;
  const reduceMotion = useReduceMotion();
  const [digits, setDigits] = useState(editing ? String(line.price) : '');
  const [description, setDescription] = useState(editing && line.name !== CUSTOM_AMOUNT_NAME ? line.name : '');
  const [describing, setDescribing] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const [shake] = useState(() => new Animated.Value(0));
  const [press] = useState(() => new Animated.Value(1));
  const amount = Number(digits || 0);
  const empty = amount <= 0;

  useEffect(() => {
    if (!limitHit) return undefined;
    const timer = setTimeout(() => setLimitHit(false), 900);
    return () => clearTimeout(timer);
  }, [limitHit]);

  const rejectKey = () => {
    // Aviso en el mismo cuadro: color + vibración (+ sacudida si se permite movimiento).
    setLimitHit(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    if (reduceMotion) return;
    shake.setValue(0);
    Animated.sequence([10, -10, 6, -6, 3, 0].map(toValue => Animated.timing(shake, { toValue, duration: 40, easing: Easing.out(Easing.quad), useNativeDriver: true }))).start();
  };
  const tap = key => {
    if (describing) Keyboard.dismiss();
    if (key !== 'back' && digits.length >= CUSTOM_AMOUNT_MAX_DIGITS) { rejectKey(); return; }
    setDigits(current => appendAmountKey(current, key));
  };
  const confirm = () => {
    if (empty) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onConfirm({ amount, description: description.trim() });
  };
  const remove = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onDelete(line);
  };

  const formatted = amount.toLocaleString('es-CL');
  return <View style={[s.sheet, { paddingBottom: Math.max(bottom, 16) }]} accessibilityViewIsModal>
    <ScreenHeader title={editing ? 'Editar monto libre' : 'Monto libre'} onClose={onClose} />

    <Pressable style={s.display} onPress={Keyboard.dismiss} accessible={false}>
      <Text style={s.caption} maxFontSizeMultiplier={1.4}>Monto a cobrar</Text>
      <Animated.View style={[s.amountRow, { transform: [{ translateX: shake }] }]}
        accessible accessibilityLiveRegion="polite" accessibilityLabel={`Monto a cobrar ${fmtMoney(amount)}`}>
        <Text style={[s.currency, empty && s.muted, limitHit && s.error]} maxFontSizeMultiplier={1.2}>$</Text>
        <Text style={[s.amount, empty && s.muted, limitHit && s.error]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.55}
          maxFontSizeMultiplier={1.2}>{formatted}</Text>
        <Caret visible={!describing} reduceMotion={reduceMotion} />
      </Animated.View>
      <Text style={[s.hint, limitHit && s.error]} maxFontSizeMultiplier={1.4}>
        {limitHit ? 'Llegaste al monto máximo.' : 'Para cobrar algo que no está en los productos.'}
      </Text>
    </Pressable>

    <View style={s.body}>
      <TextInput value={description} onChangeText={setDescription} maxLength={CUSTOM_AMOUNT_DESCRIPTION_MAX}
        onFocus={() => setDescribing(true)} onBlur={() => setDescribing(false)}
        onSubmitEditing={confirm} submitBehavior="blurAndSubmit" returnKeyType={empty ? 'done' : 'go'}
        placeholder="Descripción (opcional), ej: Bolsa extra" placeholderTextColor="#8E8E93"
        style={[s.input, describing && s.inputFocused]} accessibilityLabel="Descripción del monto, opcional" />

      <View style={s.pad}>
        {KEYS.map(key => key === 'back'
          ? <Pressable key={key} onPressIn={() => tap('back')} onLongPress={() => setDigits('')} disabled={!digits}
              delayPressIn={0} unstable_pressDelay={0}
              accessibilityRole="button" accessibilityLabel="Borrar" accessibilityHint="Mantén presionado para borrar todo"
              style={({ pressed }) => [s.key, pressed && s.backPressed]}>
              <Delete size={26} color={digits ? '#111' : '#C7C7CC'} strokeWidth={1.8} />
            </Pressable>
          : <Key key={key} label={key} accessibilityLabel={key === '00' ? 'Doble cero' : key} onPressIn={() => tap(key)} />)}
      </View>

      <View style={s.footer}>
        {editing && onDelete && <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel="Quitar monto del pedido"
          style={({ pressed }) => [s.delete, pressed && s.deletePressed]}>
          <Trash2 size={22} color={ERROR} />
        </Pressable>}
        <Animated.View style={[s.primaryWrap, { transform: [{ scale: press }] }]}>
          <Pressable onPress={confirm} disabled={empty}
            onPressIn={() => Animated.spring(press, pressSpring(0.97)).start()}
            onPressOut={() => Animated.spring(press, pressSpring(1)).start()}
            accessibilityRole="button" accessibilityState={{ disabled: empty }}
            accessibilityLabel={`${editing ? 'Actualizar' : 'Agregar al pedido'}, ${fmtMoney(amount)}`}
            style={[s.primary, empty && s.disabled]}>
            <Text style={s.primaryText} maxFontSizeMultiplier={1.3}>{editing ? 'Actualizar' : 'Agregar al pedido'}</Text>
            <Text style={s.primaryAmount} maxFontSizeMultiplier={1.3}>{fmtMoney(amount)}</Text>
          </Pressable>
        </Animated.View>
      </View>
    </View>
  </View>;
}

const s = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  display: { flex: 1, minHeight: 132, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: '#6E6E73', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 6 },
  amountRow: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%' },
  // Jerarquía por tamaño + peso: el signo acompaña, las cifras mandan. Tracking negativo en tamaño grande.
  currency: { fontSize: 32, lineHeight: 40, fontWeight: '600', color: '#6E6E73', marginRight: 4, marginTop: 4 },
  amount: { flexShrink: 1, fontSize: 56, lineHeight: 64, fontWeight: '700', color: '#111', letterSpacing: -1.8, fontVariant: ['tabular-nums'] },
  muted: { color: '#C7C7CC' },
  error: { color: ERROR },
  caret: { width: 3, height: 48, borderRadius: 1.5, backgroundColor: ACCENT_BLUE, marginLeft: 3 },
  hint: { fontSize: 13, lineHeight: 18, color: '#8E8E93', marginTop: 8, textAlign: 'center' },
  body: { paddingHorizontal: 20, gap: 16 },
  input: { minHeight: 52, borderRadius: 26, backgroundColor: '#fff', paddingHorizontal: 20, color: '#111', fontSize: 16, borderWidth: 1, borderColor: 'transparent' },
  inputFocused: { borderColor: '#8E8E93' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 24, rowGap: 12, maxWidth: 3 * 76 + 2 * 24, alignSelf: 'center' },
  key: { width: 76, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  digitKey: { backgroundColor: '#fff' },
  keyPressed: { backgroundColor: '#D9D9D6' },
  backPressed: { opacity: 0.5 },
  digit: { fontSize: 28, fontWeight: '400', color: '#111', fontVariant: ['tabular-nums'] },
  footer: { flexDirection: 'row', gap: 10, marginTop: 4 },
  delete: { width: 56, height: 56, borderRadius: BUTTON_RADIUS, backgroundColor: '#FDECEC', alignItems: 'center', justifyContent: 'center' },
  deletePressed: { backgroundColor: '#F9D7D7' },
  primaryWrap: { flex: 1 },
  primary: { height: 56, borderRadius: BUTTON_RADIUS, backgroundColor: BUTTON_PRIMARY, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22 },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  primaryAmount: { color: '#fff', fontSize: 18, fontWeight: '700', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  disabled: { opacity: 0.4 },
});
