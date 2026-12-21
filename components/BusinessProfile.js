import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Modal,
  Pressable,
  Animated,
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  Switch,
  useWindowDimensions,
} from 'react-native';
import { Phone, Mail, MapPin, Info, ChevronRight, Clock3, Wallet, Camera, Store, Users, Bike } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import UserAvatar from './UserAvatar';
import { useMyProfile, chooseAvatar, removeAvatar } from '../lib/profile';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import ScreenHeader from './ScreenHeader';
import Image from './SkeletonImage';
import DeliveryTimeButton from './DeliveryTimeButton';
import EmailSettings from './EmailSettings';
import CashRegister from './CashRegister';
import StoreOperation from './StoreOperation';
import TeamSettings from './TeamSettings';
import { fetchOperation } from '../lib/operation';
import { setDriverMode, useDriverMode } from '../lib/driverMode';
import { operationSummary } from '../lib/operationState';
import { isAdminRole, roleLabel } from '../lib/roles';
import { useCashRegister } from '../lib/shifts';
import { peekMyStore, emailSettingsOf, canManageSettings, EMAIL_KINDS } from '../lib/store';

// Grupo de filas al estilo de Ajustes: encabezado, tarjeta y nota al pie.
function Section({ title, footer, children }) {
  const rows = React.Children.toArray(children).filter(Boolean);
  if (!rows.length) return null;
  return <View style={styles.section}>
    {title ? <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text> : null}
    <View style={styles.group}>
      {rows.map((row, index) => React.cloneElement(row, { last: index === rows.length - 1 }))}
    </View>
    {footer ? <Text style={styles.sectionFooter}>{footer}</Text> : null}
  </View>;
}

// Fila base: ícono, título y valor o control a la derecha. Si navega, lleva chevron.
function Row({ Icon, title, value, onPress, accessory, last, multiline, accessibilityLabel }) {
  const content = <>
    <View style={styles.iconSlot}>{Icon ? <Icon size={20} color="#737373" /> : null}</View>
    <View style={[styles.rowBody, !last && styles.divider]}>
      {multiline ? <View style={styles.rowStack}>
        <Text style={styles.rowCaption}>{title}</Text>
        <Text style={styles.rowText}>{value}</Text>
      </View> : <>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        {value ? <Text style={styles.rowValue} numberOfLines={1}>{value}</Text> : null}
      </>}
      {accessory}
      {onPress ? <ChevronRight size={18} color="#C4C4C7" /> : null}
    </View>
  </>;
  if (!onPress) return <View style={styles.row} accessible accessibilityLabel={accessibilityLabel || `${title}: ${value}`}>{content}</View>;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>{content}</Pressable>;
}

// Perfil del negocio en pageSheet. Orden de lo más usado a lo menos usado:
// operación del día, configuración, datos de contacto y, al final, salir.
// Un vendedor (cashier, waiter, kitchen) solo ve quién es, la caja y cerrar sesión.
export default function BusinessProfile({ visible, onClose, onLogout, prepTime, onSavePrepTime }) {
  const store = peekMyStore();
  const org = store?.org || {};
  const staff = store?.staff || {};
  const admin = isAdminRole(staff);
  const register = useCashRegister(org.id, visible);
  const profile = useMyProfile();
  const driverMode = useDriverMode();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const pickPhoto = async () => {
    setPhotoBusy(true); setPhotoError('');
    try { if (await chooseAvatar()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); }
    catch (err) { setPhotoError(err.message); }
    finally { setPhotoBusy(false); }
  };
  const dropPhoto = async () => {
    setPhotoBusy(true); setPhotoError('');
    try { await removeAvatar(); } catch (err) { setPhotoError(err.message); } finally { setPhotoBusy(false); }
  };
  const changePhoto = () => {
    if (!profile.url) { pickPhoto(); return; }
    Alert.alert('Foto de perfil', undefined, [
      { text: 'Elegir otra foto', onPress: pickPhoto },
      { text: 'Quitar foto', style: 'destructive', onPress: dropPhoto },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };
  const shift = register.shift;
  const logo = org.logo_url || org.cover_url || null;
  const canConfigure = canManageSettings(store?.staff);
  const emailPrefs = emailSettingsOf(org);
  const activeEmails = EMAIL_KINDS.filter(kind => (emailPrefs[kind.key] || []).length > 0).length;

  // "Correos" entra desde la derecha y el perfil retrocede un poco, como en
  // Ajustes. Resorte sin rebote; con "Reducir movimiento" el cambio es inmediato.
  const { width } = useWindowDimensions();
  const [screen, setScreen] = useState('profile');
  const [push] = useState(() => new Animated.Value(0));
  const go = (target, done) => AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
    if (reduced) { push.setValue(target); done?.(); return; }
    Animated.spring(push, { toValue: target, useNativeDriver: true, damping: 30, stiffness: 300, mass: 1 }).start(() => done?.());
  }).catch(() => { push.setValue(target); done?.(); });
  const openEmails = () => { setScreen('emails'); go(1); };
  const openCash = () => { setScreen('cash'); go(1); };
  const openOperation = () => { setScreen('operation'); go(1); };
  const openTeam = () => { setScreen('team'); go(1); };

  // Estado de la tienda online para la fila del perfil (se refresca al abrir el perfil).
  const [operation, setOperation] = useState(null);
  useEffect(() => {
    if (!visible || !admin || !org.id) return;
    let alive = true;
    fetchOperation(org.id).then(next => { if (alive) setOperation(next); }).catch(() => {});
    return () => { alive = false; };
  }, [visible, admin, org.id]);
  const backToProfile = () => go(0, () => setScreen('profile'));
  const resetNavigation = () => { push.setValue(0); setScreen('profile'); };

  const contact = [
    org.phone && { Icon: Phone, title: 'Teléfono', value: org.phone },
    org.email && { Icon: Mail, title: 'Correo', value: org.email },
    org.address && { Icon: MapPin, title: 'Dirección', value: org.address },
    org.description && { Icon: Info, title: 'Acerca de', value: org.description },
  ].filter(Boolean);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} onDismiss={resetNavigation}>
      <View style={styles.container}>
        <Animated.View style={[styles.pane, { transform: [{ translateX: push.interpolate({ inputRange: [0, 1], outputRange: [0, -width * 0.3] }) }] }]}
          importantForAccessibility={screen === 'profile' ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={screen !== 'profile'}>
          <ScreenHeader title="Perfil" onClose={onClose} />
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
            {/* Quién está conectado: su foto (tocar para cambiarla), su nombre y el negocio con su logo. */}
            <View style={styles.identity}>
              <Pressable onPress={changePhoto} disabled={photoBusy} accessibilityRole="button"
                accessibilityLabel={profile.url ? 'Cambiar foto de perfil' : 'Agregar foto de perfil'}
                style={({ pressed }) => pressed && styles.pressedPhoto}>
                <UserAvatar url={profile.url} name={profile.name || staff.full_name} size={96} />
                <View style={styles.cameraBadge}>
                  {photoBusy ? <ActivityIndicator size="small" color="#fff" style={styles.badgeSpinner} /> : <Camera size={15} color="#fff" strokeWidth={2.2} />}
                </View>
              </Pressable>
              {photoError ? <Text style={styles.photoError}>{photoError}</Text> : null}
              <Text style={styles.name} numberOfLines={2} accessibilityRole="header">{profile.name || staff.full_name || 'Mi cuenta'}</Text>
              <View style={styles.business} accessible accessibilityLabel={`${org.name || 'Mi local'}, ${roleLabel(staff)}`}>
                {logo ? <Image source={{ uri: logo }} style={styles.logo} /> : (
                  <View style={[styles.logo, styles.avatarFallback]}>
                    <Text style={styles.logoText}>{(org.name || 'M').charAt(0).toUpperCase()}</Text>
                  </View>
                )}
                <Text style={styles.businessName} numberOfLines={1}>{org.name || 'Mi local'}</Text>
              </View>
              <Text style={styles.person}>{roleLabel(staff)}</Text>
            </View>

            <Section title="Operación">
              {admin && <Row Icon={Store} title="Tienda online" value={operationSummary(operation)} onPress={openOperation}
                accessibilityLabel={`Tienda online${operation ? `, ${operationSummary(operation)}` : ''}`} />}
              {register.enabledShifts && <Row Icon={Wallet} title="Caja" onPress={openCash}
                value={shift ? `Abierta desde las ${new Date(shift.start_time).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}` : 'Cerrada'}
                accessibilityLabel={shift ? 'Caja abierta. Ver ventas y cerrar' : 'Caja cerrada. Abrir caja'} />}
              {admin && <Row Icon={Clock3} title="Tiempo de preparación"
                accessory={<DeliveryTimeButton value={prepTime} onSave={onSavePrepTime} hideIcon />} />}
            </Section>

            {/* Repartidor propio: entra con una cuenta de vendedor y activa este modo en su teléfono. */}
            {!admin && <Section title="Reparto" footer="Muestra solo los pedidos de delivery del local y te deja marcarlos entregados con una foto. Se guarda en este teléfono.">
              <Row Icon={Bike} title="Modo repartidor" accessibilityLabel="Modo repartidor"
                accessory={<Switch value={driverMode} onValueChange={value => { Haptics.selectionAsync().catch(() => {}); setDriverMode(value); }}
                  accessibilityLabel="Modo repartidor" />} />
            </Section>}

            {canConfigure && <Section title="Configuración">
              {admin && <Row Icon={Users} title="Equipo" onPress={openTeam} accessibilityLabel="Equipo" />}
              <Row Icon={Mail} title="Correos" value={`${activeEmails} de 3 activos`} onPress={openEmails}
                accessibilityLabel={`Correos, ${activeEmails} de 3 activos`} />
            </Section>}

            {!admin ? null : contact.length > 0 ? (
              <Section title="Datos del negocio" footer="Para editarlos, entra al panel web.">
                {contact.map(item => <Row key={item.title} Icon={item.Icon} title={item.title} value={item.value} multiline />)}
              </Section>
            ) : <Text style={styles.hint}>Completa los datos de tu negocio en el panel web para verlos aquí.</Text>}

            {/* Acción destructiva al final de la lista, no siempre a la vista. */}
            <Pressable onPress={onLogout} accessibilityRole="button" accessibilityLabel="Cerrar sesión"
              style={({ pressed }) => [styles.logout, pressed && styles.rowPressed]}>
              <Text style={styles.logoutText}>Cerrar sesión</Text>
            </Pressable>
          </ScrollView>
        </Animated.View>

        {screen !== 'profile' && (
          <Animated.View style={[styles.pane, styles.pushed, { transform: [{ translateX: push.interpolate({ inputRange: [0, 1], outputRange: [width, 0] }) }] }]}>
            {screen === 'emails' ? <EmailSettings onBack={backToProfile} />
              : screen === 'operation' ? <StoreOperation organizationId={org.id} initial={operation} onChange={setOperation} onBack={backToProfile} />
              : screen === 'team' ? <TeamSettings organizationId={org.id} myId={store?.user?.id} onBack={backToProfile} />
              : <CashRegister register={register} staff={staff} userId={store?.user?.id} organizationId={org.id} onBack={backToProfile} />}
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  pane: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  pushed: { ...StyleSheet.absoluteFill, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: -4, height: 0 } },
  body: { flex: 1 },
  bodyContent: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 },
  identity: { alignItems: 'center', marginTop: 8, marginBottom: 28 },
  avatar: { width: 84, height: 84, borderRadius: 42, backgroundColor: '#E3E3E8' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 34, fontWeight: '700', color: '#111' },
  name: { fontSize: 22, fontWeight: '700', color: '#111', letterSpacing: -0.4, marginTop: 12, textAlign: 'center' },
  person: { fontSize: 13, color: '#8E8E93', marginTop: 4, textAlign: 'center' },
  pressedPhoto: { opacity: 0.7 },
  cameraBadge: { position: 'absolute', right: -2, bottom: -2, width: 32, height: 32, borderRadius: 16, backgroundColor: '#111', borderWidth: 3, borderColor: SCREEN_BACKGROUND, alignItems: 'center', justifyContent: 'center' },
  badgeSpinner: { transform: [{ scale: 0.7 }] },
  photoError: { fontSize: 13, color: '#C62828', marginTop: 10, textAlign: 'center' },
  business: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8, maxWidth: '90%' },
  logo: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#E3E3E8' },
  logoText: { fontSize: 11, fontWeight: '700', color: '#111' },
  businessName: { fontSize: 15, fontWeight: '500', color: '#3A3A3C', flexShrink: 1 },
  section: { marginBottom: 28 },
  sectionTitle: { color: '#6E6E73', fontSize: 13, fontWeight: '600', letterSpacing: 0.2, textTransform: 'uppercase', marginBottom: 8, marginHorizontal: 16 },
  sectionFooter: { color: '#6E6E73', fontSize: 13, lineHeight: 18, marginTop: 8, marginHorizontal: 16 },
  group: { backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, backgroundColor: '#fff' },
  rowPressed: { backgroundColor: '#EDEDEA' },
  iconSlot: { width: 24, alignItems: 'center', marginRight: 14 },
  rowBody: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 14, paddingVertical: 4 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E2E2DE' },
  rowTitle: { flex: 1, fontSize: 17, color: '#111', letterSpacing: -0.3 },
  rowValue: { fontSize: 15, color: '#8E8E93', fontVariant: ['tabular-nums'], flexShrink: 1 },
  rowStack: { flex: 1, paddingVertical: 8 },
  rowCaption: { fontSize: 13, color: '#8E8E93' },
  rowText: { fontSize: 17, color: '#111', letterSpacing: -0.3, marginTop: 2, lineHeight: 22 },
  hint: { fontSize: 13, color: '#8E8E93', textAlign: 'center', marginBottom: 28, lineHeight: 18 },
  logout: { minHeight: 52, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  logoutText: { color: '#D70015', fontWeight: '600', fontSize: 17 },
});
