import React, { useEffect, useRef, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyRound, Share as ShareIcon, UserPlus } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import ScreenHeader from './ScreenHeader';
import UserAvatar from './UserAvatar';
import { LinkRow, Section, list } from './SettingsList';
import { createSeller, fetchTeam, resetSellerPin, setSellerActive } from '../lib/team';
import { formatPin, isEmail, memberActions, memberSubtitle, sortTeam } from '../lib/teamState';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import SegmentedControl from './SegmentedControl';
import { ACCENT_BLUE } from '../lib/colors';

const ROLE_OPTIONS = [{ key: 'cashier', label: 'Vendedor' }, { key: 'driver', label: 'Repartidor' }];

// El PIN temporal se muestra una sola vez: grande, separado en dos grupos para dictarlo,
// con Compartir (WhatsApp, Mensajes) y Listo para descartarlo.
function PinCard({ pin, name, onDone }) {
  const share = () => Share.share({ message: `Hola${name ? ` ${name}` : ''}, tu PIN temporal de FoodHub es ${pin}. Al entrar te pedirá crear uno nuevo.` }).catch(() => {});
  return <View style={styles.pinCard} accessible={false}>
    <View style={styles.pinIcon}><KeyRound size={20} color="#111" /></View>
    <Text style={styles.pinTitle}>PIN temporal{name ? ` de ${name}` : ''}</Text>
    <Text style={styles.pin} selectable accessibilityLabel={`PIN ${String(pin).split('').join(' ')}`}>{formatPin(pin)}</Text>
    <Text style={styles.pinNote}>Entrégalo ahora: no se volverá a mostrar. Deberá cambiarlo al ingresar.</Text>
    <View style={styles.pinActions}>
      <Pressable onPress={share} accessibilityRole="button" style={({ pressed }) => [styles.pinButton, pressed && styles.pressed]}>
        <ShareIcon size={17} color="#111" /><Text style={styles.pinButtonText}>Compartir</Text>
      </Pressable>
      <Pressable onPress={onDone} accessibilityRole="button" style={({ pressed }) => [styles.pinButton, styles.pinDone, pressed && styles.pressed]}>
        <Text style={[styles.pinButtonText, styles.pinDoneText]}>Listo</Text>
      </Pressable>
    </View>
  </View>;
}

// Alta de un vendedor o repartidor: rol, nombre y correo. El correo se valida al salir del campo, no al enviar.
function NewSeller({ organizationId, onCreated, onCancel }) {
  const [role, setRole] = useState('cashier');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const emailRef = useRef(null);
  const emailInvalid = emailTouched && email.trim() && !isEmail(email);
  const submit = async () => {
    setEmailTouched(true);
    if (!isEmail(email) || busy) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); return; }
    setBusy(true); setError('');
    try {
      const data = await createSeller({ name, email, organizationId, role });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onCreated({ pin: data.pin, name: name.trim() || email.trim().split('@')[0] });
    } catch (err) {
      setError(err.message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally { setBusy(false); }
  };
  return <Section title={role === 'driver' ? 'Nuevo repartidor' : 'Nuevo vendedor'} footer={error || (emailInvalid ? 'Revisa el correo: falta algo, como la @ o el dominio.'
    : role === 'driver' ? 'Entrará con este correo y un PIN de 6 dígitos. Solo verá los pedidos de delivery del local.' : 'Entrará con este correo y un PIN de 6 dígitos.')}
    footerTone={error || emailInvalid ? 'error' : undefined}>
    <View style={styles.roleRow}>
      <SegmentedControl options={ROLE_OPTIONS} value={role} onChange={setRole} />
    </View>
    <View style={[list.row, styles.field]}>
      <View style={[list.body, list.divider]}>
        <Text style={styles.fieldLabel}>Nombre</Text>
        <TextInput value={name} onChangeText={setName} placeholder="María" placeholderTextColor="#AEAEB2" autoFocus
          autoCapitalize="words" textContentType="name" returnKeyType="next" onSubmitEditing={() => emailRef.current?.focus()}
          style={styles.input} accessibilityLabel="Nombre" editable={!busy} />
      </View>
    </View>
    <View style={[list.row, styles.field]}>
      <View style={list.body}>
        <Text style={styles.fieldLabel}>Correo</Text>
        <TextInput ref={emailRef} value={email} onChangeText={value => { setEmail(value); setError(''); }} onBlur={() => setEmailTouched(true)}
          placeholder="maria@tulocal.cl" placeholderTextColor="#AEAEB2" keyboardType="email-address" autoCapitalize="none"
          autoCorrect={false} textContentType="emailAddress" returnKeyType="go" onSubmitEditing={submit}
          style={[styles.input, emailInvalid && styles.inputError]} accessibilityLabel="Correo" editable={!busy} />
      </View>
    </View>
    <View style={styles.formActions}>
      <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
        <Text style={styles.secondaryText}>Cancelar</Text>
      </Pressable>
      <Pressable onPress={submit} disabled={busy} accessibilityRole="button" accessibilityState={{ busy }}
        style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
        {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryText}>Crear y generar PIN</Text>}
      </Pressable>
    </View>
  </Section>;
}

// Equipo del local: quién tiene acceso, alta de vendedores, PIN nuevo y activar/desactivar.
// Las acciones de cada persona salen de una hoja de acciones nativa; desactivar va en rojo.
export default function TeamSettings({ organizationId, myId, initial, onBack }) {
  const [members, setMembers] = useState(initial ? sortTeam(initial) : null);
  const [loadError, setLoadError] = useState('');
  const [adding, setAdding] = useState(false);
  const [pinCard, setPinCard] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  const fetchNow = () => fetchTeam(organizationId).then(data => setMembers(sortTeam(data))).catch(err => setLoadError(err.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchNow(); }, [organizationId]);
  const load = () => { setLoadError(''); fetchNow(); };

  const run = async (member, task, success) => {
    setBusyId(member.id); setError('');
    try {
      const data = await task();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      success?.(data);
      load();
    } catch (err) {
      setError(err.message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally { setBusyId(null); }
  };

  const openMember = member => {
    const allowed = memberActions(member, myId);
    const options = [];
    if (allowed.canResetPin) options.push({ label: 'Generar PIN nuevo', action: () => run(member, () => resetSellerPin(member.id), data => setPinCard({ pin: data.pin, name: member.full_name })) });
    if (allowed.canToggleActive) {
      options.push(allowed.active
        ? { label: 'Desactivar cuenta', destructive: true, action: () => run(member, () => setSellerActive(member.id, false)) }
        : { label: 'Activar cuenta', action: () => run(member, () => setSellerActive(member.id, true)) });
    }
    if (!options.length) return;
    Haptics.selectionAsync().catch(() => {});
    const message = allowed.canResetPin ? 'El PIN actual dejará de funcionar si generas uno nuevo.' : undefined;
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions({
        title: member.full_name || 'Sin nombre', message,
        options: [...options.map(option => option.label), 'Cancelar'],
        cancelButtonIndex: options.length,
        destructiveButtonIndex: options.findIndex(option => option.destructive),
      }, index => options[index]?.action());
    } else {
      Alert.alert(member.full_name || 'Sin nombre', message, [
        ...options.map(option => ({ text: option.label, style: option.destructive ? 'destructive' : 'default', onPress: option.action })),
        { text: 'Cancelar', style: 'cancel' },
      ]);
    }
  };

  return <View style={styles.container}>
    <ScreenHeader variant="sheet" title="Equipo" onBack={onBack} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets>
      {pinCard && <PinCard pin={pinCard.pin} name={pinCard.name} onDone={() => setPinCard(null)} />}

      {adding ? <NewSeller organizationId={organizationId} onCancel={() => setAdding(false)}
        onCreated={created => { setAdding(false); setPinCard(created); load(); }} />
        : <Section>
          <LinkRow Icon={UserPlus} tint={ACCENT_BLUE} title="Agregar vendedor o repartidor" onPress={() => { setPinCard(null); setAdding(true); }} />
        </Section>}

      {!members ? <View style={styles.center}>
        {loadError ? <>
          <Text style={styles.loadError}>{loadError}</Text>
          <Pressable onPress={load} accessibilityRole="button" style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
            <Text style={styles.secondaryText}>Reintentar</Text>
          </Pressable>
        </> : <ActivityIndicator color="#8E8E93" />}
      </View> : <Section title={`${members.length} ${members.length === 1 ? 'persona' : 'personas'}`}
        footer={error || 'Toca a alguien para generarle un PIN nuevo o desactivar su cuenta. Los roles se cambian en el panel web.'}
        footerTone={error ? 'error' : undefined}>
        {members.map(member => {
          const allowed = memberActions(member, myId);
          const actionable = allowed.canResetPin || allowed.canToggleActive;
          return <LinkRow key={member.id} title={`${member.full_name || 'Sin nombre'}${member.id === myId ? ' (tú)' : ''}`}
            detail={memberSubtitle(member)} dim={!allowed.active} onPress={actionable ? () => openMember(member) : undefined}
            leading={<View style={!allowed.active && styles.inactive}><UserAvatar url={member.avatar_url} name={member.full_name} size={32} /></View>}
            accessory={busyId === member.id ? <ActivityIndicator size="small" color="#8E8E93" /> : null} />;
        })}
      </Section>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  roleRow: { padding: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 48 },
  center: { alignItems: 'center', padding: 32, gap: 14 },
  loadError: { fontSize: 15, color: '#6E6E73', textAlign: 'center' },
  pressed: { opacity: 0.6 },
  inactive: { opacity: 0.45 },
  field: { paddingLeft: 16 },
  fieldLabel: { width: 72, fontSize: 17, color: '#111', letterSpacing: -0.3 },
  input: { flex: 1, fontSize: 17, color: '#111', paddingVertical: 8, letterSpacing: -0.3 },
  inputError: { color: '#D70015' },
  formActions: { flexDirection: 'row', gap: 10, padding: 12, paddingTop: 4 },
  primary: { flex: 1, minHeight: 48, borderRadius: 24, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  secondary: { minHeight: 48, paddingHorizontal: 20, borderRadius: 24, backgroundColor: '#F2F2F0', alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: '#111', fontSize: 16, fontWeight: '600' },
  pinCard: { backgroundColor: '#fff', borderRadius: 18, padding: 20, alignItems: 'center', marginBottom: 28 },
  pinIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F2F2F0', alignItems: 'center', justifyContent: 'center' },
  pinTitle: { fontSize: 15, color: '#6E6E73', marginTop: 10 },
  pin: { fontSize: 44, fontWeight: '700', letterSpacing: 4, color: '#111', marginTop: 4, fontVariant: ['tabular-nums'] },
  pinNote: { fontSize: 13, lineHeight: 18, color: '#6E6E73', textAlign: 'center', marginTop: 6, maxWidth: 280 },
  pinActions: { flexDirection: 'row', gap: 10, marginTop: 16, alignSelf: 'stretch' },
  pinButton: { flex: 1, minHeight: 48, borderRadius: 24, backgroundColor: '#F2F2F0', flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  pinButtonText: { fontSize: 16, fontWeight: '600', color: '#111' },
  pinDone: { backgroundColor: '#111' },
  pinDoneText: { color: '#fff' },
});
