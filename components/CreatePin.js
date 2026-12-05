import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { supabase } from '../lib/supabase';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import PinPad, { PinDots, PIN_LENGTH } from './PinPad';

/**
 * Primer ingreso con PIN temporal (user_metadata.must_change_pin, lo marca el POS web
 * al crear o resetear un vendedor): crear y confirmar el PIN propio, igual que
 * /update-password?first=1 en la web. Al guardarlo, la sesión se actualiza y la app sigue.
 */
export default function CreatePin({ name }) {
  const [first, setFirst] = useState(null);
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [shake, setShake] = useState(0);

  const fail = message => { setError(message); setPin(''); setShake(count => count + 1); };

  const save = async value => {
    setSaving(true);
    setError('');
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password: value, data: { must_change_pin: false } });
      if (updateError) throw updateError;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      setFirst(null);
      fail(/different from the old/i.test(err?.message || '') ? 'Elige un PIN distinto al temporal.' : 'No se pudo guardar el PIN. Inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const change = value => {
    if (saving) return;
    setPin(value);
    if (error && value) setError('');
    if (value.length < PIN_LENGTH) return;
    if (!first) {
      if (/^(\d)\1{5}$/.test(value) || '0123456789'.includes(value) || '9876543210'.includes(value)) {
        fail('Ese PIN es muy fácil de adivinar. Elige otro.');
        return;
      }
      setFirst(value);
      setPin('');
    } else if (value !== first) {
      setFirst(null);
      fail('Los PIN no coinciden. Vuelve a crearlo.');
    } else {
      save(value);
    }
  };

  return <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
    <StatusBar style="dark" />
    <ScrollView contentContainerStyle={styles.content} bounces={false} showsVerticalScrollIndicator={false}>
      <Text style={styles.title} accessibilityRole="header">{first ? 'Confirma tu PIN' : 'Crea tu PIN'}</Text>
      <Text style={styles.detail}>{first ? 'Ingrésalo otra vez.'
        : `${name ? `Hola, ${name.split(' ')[0]}. ` : ''}Es tu primer ingreso: elige un PIN de 6 dígitos para entrar a FoodHub.`}</Text>
      <PinDots value={pin} shake={shake} />
      <View style={styles.status} accessibilityLiveRegion="polite">
        {saving ? <ActivityIndicator color="#8E8E93" /> : error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
      <PinPad value={pin} onChange={change} disabled={saving} />
      <Pressable onPress={() => supabase.auth.signOut()} disabled={saving} accessibilityRole="button" style={styles.link}>
        <Text style={styles.linkText}>Cancelar</Text>
      </Pressable>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: '#111', letterSpacing: -0.6, textAlign: 'center' },
  detail: { fontSize: 15, lineHeight: 21, color: '#6E6E73', textAlign: 'center', marginTop: 8, marginBottom: 28, paddingHorizontal: 12 },
  status: { minHeight: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  error: { color: '#B42318', fontSize: 14, lineHeight: 19, textAlign: 'center' },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
  linkText: { fontSize: 15, fontWeight: '600', color: '#6E6E73' },
});
