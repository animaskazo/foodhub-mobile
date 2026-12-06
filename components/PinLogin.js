import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '../lib/supabase';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { PIN_LENGTH, loginErrorMessage, notePinLogin } from '../lib/pin';
import UserAvatar from './UserAvatar';
import PinPad, { PinDots } from './PinPad';

/**
 * Reingreso rápido: foto, nombre, negocio y el PIN de 6 dígitos. Se envía solo al
 * completar el sexto dígito. El PIN es la contraseña de la cuenta (así lo crea el
 * POS web). Si la cuenta está desactivada o debe crear su PIN, lo resuelve la app
 * apenas hay sesión.
 */
export default function PinLogin({ account, notice = '', onChangeAccount, onUsePassword }) {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(notice);
  const [errorKey, setErrorKey] = useState(0);
  const [logoFailed, setLogoFailed] = useState(false);
  const clearTimer = useRef(null);
  useEffect(() => () => clearTimeout(clearTimer.current), []);
  useEffect(() => { if (notice) setError(notice); }, [notice]);

  const submit = async value => {
    setLoading(true);
    setError('');
    try {
      notePinLogin();
      const { error: authError } = await supabase.auth.signInWithPassword({ email: account.email, password: value });
      if (authError) throw authError;
    } catch (err) {
      const message = loginErrorMessage(err?.message, true);
      setError(message);
      AccessibilityInfo.announceForAccessibility?.(message);
      setErrorKey(count => count + 1);
      // Los puntos llenos se ven en rojo durante la sacudida y luego se vacían.
      clearTimer.current = setTimeout(() => setPin(''), 450);
    } finally {
      setLoading(false);
    }
  };

  const change = value => {
    if (loading) return;
    clearTimeout(clearTimer.current);
    setPin(value);
    if (error && value) setError('');
    if (value.length === PIN_LENGTH) submit(value);
  };

  const forgot = () => Alert.alert('¿Olvidaste tu PIN?',
    'Pídele a tu administrador un PIN nuevo (FoodHub web › Configuración › Equipo). Entra con ese PIN temporal y la app te pedirá crear el tuyo.',
    [{ text: 'Ingresar con contraseña', onPress: onUsePassword }, { text: 'Entendido', style: 'cancel' }]);

  const name = account.fullName || account.email;
  return <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
    <StatusBar style="dark" />
    <ScrollView contentContainerStyle={styles.content} bounces={false} showsVerticalScrollIndicator={false}>
      <View style={styles.identity}>
        <UserAvatar url={account.avatarUrl} name={name} size={88} />
        <Text style={styles.name} numberOfLines={1} accessibilityRole="header">{name}</Text>
        <View style={styles.business} accessible accessibilityLabel={account.storeName || 'FoodHub'}>
          {account.logoUrl && !logoFailed
            ? <Image source={{ uri: account.logoUrl }} style={styles.logo} onError={() => setLogoFailed(true)} />
            : <View style={[styles.logo, styles.logoFallback]}><Text style={styles.logoText}>{(account.storeName || 'F').charAt(0).toUpperCase()}</Text></View>}
          <Text style={styles.businessName} numberOfLines={1}>{account.storeName || 'FoodHub'}</Text>
        </View>
      </View>

      <Text style={styles.caption}>Ingresa tu PIN</Text>
      <PinDots value={pin} errorKey={errorKey} />
      <View style={styles.status}>
        {loading ? <ActivityIndicator color="#8E8E93" accessibilityLabel="Verificando PIN" />
          : error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      <PinPad value={pin} onChange={change} disabled={loading} />

      <View style={styles.links}>
        <Pressable onPress={forgot} disabled={loading} accessibilityRole="button" style={styles.link}>
          <Text style={styles.linkText}>¿Olvidaste tu PIN?</Text>
        </Pressable>
        <Pressable onPress={onChangeAccount} disabled={loading} accessibilityRole="button" style={styles.link}
          accessibilityLabel={`No soy ${name}. Usar otra cuenta`}>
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
  caption: { fontSize: 15, color: '#3A3A3C', textAlign: 'center', marginBottom: 10 },
  status: { minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  error: { color: '#C62828', fontSize: 14, lineHeight: 19, textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', columnGap: 24, flexWrap: 'wrap', marginTop: 20 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  linkText: { fontSize: 15, fontWeight: '600', color: '#6E6E73' },
});
