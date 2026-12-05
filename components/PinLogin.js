import React, { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '../lib/supabase';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import UserAvatar from './UserAvatar';
import PinPad, { PinDots, PIN_LENGTH } from './PinPad';

export const loginErrorMessage = (message, pin) => (message === 'Invalid login credentials'
  ? pin ? 'PIN incorrecto.' : 'Correo, contraseña o PIN incorrectos.'
  : /rate limit|too many/i.test(message) ? 'Demasiados intentos. Espera un momento e inténtalo de nuevo.'
  : /fetch failed|hostname could not be found|getaddrinfo|network request failed/i.test(message)
    ? 'No se pudo conectar con FoodHub. Revisa la conexión a internet.'
    : message || 'No se pudo iniciar sesión.');

/**
 * Reingreso rápido del vendedor: su foto, su nombre y el PIN de 6 dígitos.
 * Se envía solo al completar el sexto dígito. El PIN es la contraseña de su
 * cuenta (así lo crea el POS web), por eso usa el mismo inicio de sesión.
 */
export default function PinLogin({ account, onChangeAccount }) {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shake, setShake] = useState(0);
  const [logoFailed, setLogoFailed] = useState(false);

  const submit = async value => {
    setLoading(true);
    setError('');
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: account.email, password: value });
      if (authError) throw authError;
      const { data: staff } = await supabase.from('staff').select('is_active').eq('id', data.user.id).maybeSingle();
      if (staff && staff.is_active === false) {
        await supabase.auth.signOut();
        setError('Cuenta desactivada. Habla con tu administrador.');
        setPin('');
      }
      // Con sesión iniciada, la app reemplaza esta pantalla.
    } catch (err) {
      setError(loginErrorMessage(String(err?.message || ''), true));
      setPin('');
      setShake(count => count + 1);
    } finally {
      setLoading(false);
    }
  };

  const change = value => {
    if (loading) return;
    setPin(value);
    if (error && value) setError('');
    if (value.length === PIN_LENGTH) submit(value);
  };

  const forgot = () => Alert.alert('¿Olvidaste tu PIN?',
    'Pídele a tu administrador que te genere uno nuevo desde FoodHub web, en Configuración › Equipo. Al entrar con él, la app te pedirá crear tu PIN.');

  return <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
    <StatusBar style="dark" />
    <ScrollView contentContainerStyle={styles.content} bounces={false} showsVerticalScrollIndicator={false}>
      <View style={styles.identity}>
        <UserAvatar url={account.avatarUrl} name={account.fullName || account.email} size={88} />
        <Text style={styles.name} numberOfLines={1} accessibilityRole="header">{account.fullName || account.email}</Text>
        <View style={styles.business}>
          {account.logoUrl && !logoFailed
            ? <Image source={{ uri: account.logoUrl }} style={styles.logo} onError={() => setLogoFailed(true)} />
            : <View style={[styles.logo, styles.logoFallback]}><Text style={styles.logoText}>{(account.storeName || 'F').charAt(0).toUpperCase()}</Text></View>}
          <Text style={styles.businessName} numberOfLines={1}>{account.storeName || 'FoodHub'}</Text>
        </View>
      </View>

      <Text style={styles.caption}>Ingresa tu PIN</Text>
      <PinDots value={pin} shake={shake} />
      <View style={styles.status} accessibilityLiveRegion="polite">
        {loading ? <ActivityIndicator color="#8E8E93" /> : error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      <PinPad value={pin} onChange={change} disabled={loading} />

      <View style={styles.links}>
        <Pressable onPress={forgot} disabled={loading} accessibilityRole="button" style={styles.link}>
          <Text style={styles.linkText}>¿Olvidaste tu PIN?</Text>
        </Pressable>
        <Pressable onPress={onChangeAccount} disabled={loading} accessibilityRole="button" style={styles.link}>
          <Text style={styles.linkText}>Usar otra cuenta</Text>
        </Pressable>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 16 },
  identity: { alignItems: 'center', marginBottom: 28 },
  name: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: '#111', letterSpacing: -0.4, marginTop: 14, maxWidth: '90%' },
  business: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 6, maxWidth: '90%' },
  logo: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#E3E3E8' },
  logoFallback: { alignItems: 'center', justifyContent: 'center' },
  logoText: { fontSize: 10, fontWeight: '700', color: '#111' },
  businessName: { fontSize: 15, color: '#6E6E73', flexShrink: 1 },
  caption: { fontSize: 15, color: '#3A3A3C', textAlign: 'center', marginBottom: 12 },
  status: { minHeight: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  error: { color: '#B42318', fontSize: 14, lineHeight: 19, textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', columnGap: 24, flexWrap: 'wrap', marginTop: 20 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  linkText: { fontSize: 15, fontWeight: '600', color: '#6E6E73' },
});
