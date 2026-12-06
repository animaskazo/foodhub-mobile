import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { supabase } from '../lib/supabase';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { PIN_LENGTH, newPinProblem, notePinLogin, savePinErrorMessage } from '../lib/pin';
import PinPad, { PinDots, useReduceMotion } from './PinPad';

/**
 * Primer ingreso con el PIN temporal que genera el admin al crear o resetear un
 * vendedor (user_metadata.must_change_pin): crear y confirmar el PIN propio, igual
 * que /update-password?first=1 en la web. Al guardarlo la sesión se actualiza y la
 * app continúa sola. Paso 1 → paso 2 entra desde la derecha (como iOS); con
 * Reducir movimiento es un fundido.
 */
export default function CreatePin({ name }) {
  const [first, setFirst] = useState(null);
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0);
  const reduceMotion = useReduceMotion();
  const enter = useRef(new Animated.Value(1)).current;
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const step = next => {
    setFirst(next);
    setPin('');
    enter.setValue(0);
    Animated.spring(enter, { toValue: 1, damping: 35, stiffness: 300, mass: 1, useNativeDriver: true }).start();
  };

  const fail = (message, restart) => {
    setError(message);
    AccessibilityInfo.announceForAccessibility?.(message);
    setErrorKey(count => count + 1);
    timer.current = setTimeout(() => { if (restart) step(null); else setPin(''); }, 450);
  };

  const save = async value => {
    setSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: value, data: { must_change_pin: false } });
      if (updateError) throw updateError;
      notePinLogin();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      fail(savePinErrorMessage(err?.message), true);
    } finally {
      setSaving(false);
    }
  };

  const change = value => {
    if (saving) return;
    clearTimeout(timer.current);
    setPin(value);
    if (error && value) setError('');
    if (value.length < PIN_LENGTH) return;
    if (!first) {
      const problem = newPinProblem(value);
      if (problem) fail(problem, false);
      else step(value);
    } else if (value !== first) {
      fail('Los PIN no coinciden. Vuelve a crearlo.', true);
    } else {
      save(value);
    }
  };

  const slide = reduceMotion
    ? { opacity: enter }
    : { opacity: enter, transform: [{ translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [first ? 60 : -60, 0] }) }] };

  return <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
    <StatusBar style="dark" />
    <ScrollView contentContainerStyle={styles.content} bounces={false} showsVerticalScrollIndicator={false}>
      <Animated.View style={slide}>
        <Text style={styles.stepLabel}>{first ? 'Paso 2 de 2' : 'Paso 1 de 2'}</Text>
        <Text style={styles.title} accessibilityRole="header">{first ? 'Confirma tu PIN' : 'Crea tu PIN'}</Text>
        <Text style={styles.detail}>{first ? 'Ingrésalo otra vez para confirmarlo.'
          : `${name ? `Hola, ${name.split(' ')[0]}. ` : ''}Reemplaza el PIN temporal por uno de 6 dígitos que solo tú sepas.`}</Text>
        <PinDots value={pin} errorKey={errorKey} />
      </Animated.View>
      <View style={styles.status}>
        {saving ? <ActivityIndicator color="#8E8E93" accessibilityLabel="Guardando PIN" />
          : error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <PinPad value={pin} onChange={change} disabled={saving} />
      <View style={styles.links}>
        {first && <Pressable onPress={() => { setError(''); step(null); }} disabled={saving} accessibilityRole="button" style={styles.link}>
          <Text style={styles.linkText}>Volver a elegir</Text>
        </Pressable>}
        <Pressable onPress={() => supabase.auth.signOut()} disabled={saving} accessibilityRole="button" style={styles.link}
          accessibilityHint="Cierra la sesión sin cambiar el PIN">
          <Text style={styles.linkText}>Cancelar</Text>
        </Pressable>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16 },
  stepLabel: { fontSize: 13, fontWeight: '600', color: '#8E8E93', textAlign: 'center', letterSpacing: 0.2, marginBottom: 6 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: '#111', letterSpacing: -0.6, textAlign: 'center' },
  detail: { fontSize: 15, lineHeight: 21, color: '#6E6E73', textAlign: 'center', marginTop: 8, marginBottom: 24, paddingHorizontal: 12 },
  status: { minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  error: { color: '#C62828', fontSize: 14, lineHeight: 19, textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', columnGap: 24, marginTop: 20 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  linkText: { fontSize: 15, fontWeight: '600', color: '#6E6E73' },
});
