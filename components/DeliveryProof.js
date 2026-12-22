import React, { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Bike, Camera, Maximize2 } from 'lucide-react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { BUTTON_PRIMARY } from '../lib/buttonTheme';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { driverStep, isOwnDelivery } from '../lib/delivery';
import { captureDeliveryPhoto, deliverOrder, peekDriverId, pendingPayment, takeOrder } from '../lib/driverMode';
import { fmtMoney } from '../lib/store';
import DoneOverlay from './DoneOverlay';
import PhotoViewer from './PhotoViewer';
import OrderInfoCard from './OrderInfoCard';

const time = iso => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

// Repartidor: botón principal del detalle. Primero "Tomar pedido" (queda a su nombre)
// y después "Marcar entregado", que pide la foto de la entrega. Sin foto no se marca.
// onDelivered: el detalle muestra la confirmación (check con fondo desenfocado),
// porque al quedar entregado este botón deja de mostrarse.
// onNeedPayment: si falta pagar, no se puede marcar entregado; abre Registrar pago.
export function DeliverAction({ order, onOrderUpdated, onDelivered, onNeedPayment }) {
  const driverId = peekDriverId();
  const [busy, setBusy] = useState(null); // 'take' | 'photo' | 'saving'
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [finish] = useState(() => () => setDone(null));
  const step = driverStep(order, driverId);
  if (!driverId || !onOrderUpdated || !order || (!step && !done)) return null;

  const fail = err => {
    setBusy(null);
    setError(err.message || 'No se pudo guardar. Inténtalo de nuevo.');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
  };
  const take = async () => {
    setError(''); setBusy('take');
    try {
      onOrderUpdated(await takeOrder(order));
      setBusy(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) { fail(err); }
  };
  const deliver = async () => {
    setError(''); setBusy('photo');
    try {
      const due = await pendingPayment(order);
      if (due > 0) {
        setBusy(null);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        Alert.alert('Falta registrar el pago', `Quedan ${fmtMoney(due)} por cobrar. Registra el pago antes de marcar el pedido como entregado.`,
          onNeedPayment ? [{ text: 'Cancelar', style: 'cancel' }, { text: 'Registrar pago', onPress: onNeedPayment }] : [{ text: 'OK' }]);
        return;
      }
      const photo = await captureDeliveryPhoto();
      if (!photo) { setBusy(null); return; }
      setBusy('saving');
      const saved = await deliverOrder(order, photo);
      setBusy(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (onDelivered) { onDelivered(); onOrderUpdated(saved); return; }
      onOrderUpdated(saved);
      setDone('Entregado');
    } catch (err) { fail(err); }
  };

  const taking = step === 'take';
  const label = busy === 'saving' ? 'Guardando entrega…' : taking ? 'Tomar pedido' : 'Marcar entregado';
  const Icon = taking ? Bike : Camera;
  return <View style={s.action}>
    {step && <Pressable onPress={taking ? take : deliver} disabled={!!busy} accessibilityRole="button"
      accessibilityLabel={taking ? `Tomar el pedido ${order.order_number || ''} para repartirlo`
        : `Marcar entregado el pedido ${order.order_number || ''}. Abre la cámara para la foto de la entrega`}
      accessibilityState={{ busy: !!busy, disabled: !!busy }}
      style={({ pressed }) => [s.button, pressed && { opacity: 0.75 }, busy && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator color="#fff" /> : <Icon size={20} color="#fff" />}
      <Text style={s.buttonText}>{label}</Text>
    </Pressable>}
    <Text style={[s.hint, error && s.error]} accessibilityLiveRegion="polite">
      {error || (taking ? 'Queda a tu nombre y deja de verse para los demás repartidores.' : 'Con el pago registrado, toma una foto del pedido entregado como comprobante.')}
    </Text>
    <Modal visible={!!done} transparent animationType="none" presentationStyle="overFullScreen" statusBarTranslucent>
      <DoneOverlay visible={!!done} label={done || ''} onDone={finish} />
    </Modal>
  </View>;
}

// Admin y repartidor: quién lleva el pedido, cuándo lo tomó y la foto de la entrega.
export function DeliveryInfo({ order }) {
  const [open, setOpen] = useState(false);
  const [photoState, setPhotoState] = useState('loading'); // loading | ready | missing
  if (!isOwnDelivery(order) || (!order.driver_id && !order.delivery_photo_url)) return null;
  const uri = order.delivery_photo_url;
  const driverName = order.driver?.full_name || 'Repartidor';
  const parts = [order.picked_up_at && `tomó el pedido a las ${time(order.picked_up_at)}`,
    order.status === 'delivered' && order.delivered_at && `entregó a las ${time(order.delivered_at)}`].filter(Boolean);
  return <OrderInfoCard title="Reparto">
    <View style={s.driverRow} accessible accessibilityLabel={`${driverName}${parts.length ? `, ${parts.join(', ')}` : ''}`}>
      <Bike size={17} color="#8E8E93" />
      <View style={{ flex: 1 }}>
        <Text style={s.primary}>{driverName}</Text>
        {parts.length ? <Text style={s.secondary}>{parts.join(' · ').replace(/^./, c => c.toUpperCase())}</Text> : null}
      </View>
    </View>
    {uri && photoState !== 'missing' ? <Pressable onPress={() => photoState === 'ready' && setOpen(true)} accessibilityRole="imagebutton"
      accessibilityLabel="Foto de la entrega. Toca para verla en pantalla completa" style={s.photoWrap}>
      <Image source={{ uri }} style={s.photo} contentFit="cover" transition={150}
        onLoad={() => setPhotoState('ready')} onError={() => setPhotoState('missing')} />
      {photoState === 'loading' ? <View style={s.photoLoading}><ActivityIndicator color="#6E6E73" /></View>
        : <View style={s.expand}><Maximize2 size={14} color="#fff" /></View>}
    </Pressable> : null}
    {open && <PhotoViewer uri={uri} label="Foto de la entrega" onClose={() => setOpen(false)} />}
  </OrderInfoCard>;
}

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };
const s = StyleSheet.create({
  action: { marginBottom: 16 },
  button: { minHeight: 56, borderRadius: 16, backgroundColor: BUTTON_PRIMARY, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20 },
  buttonText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  hint: { fontSize: 13, lineHeight: 18, color: '#6E6E73', textAlign: 'center', marginTop: 8 },
  error: { color: '#B42318' },
  driverRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 11 },
  primary: { fontSize: 15, fontWeight: '600', color: '#000' },
  secondary: { fontSize: 13, color: '#6E6E73', marginTop: 2, lineHeight: 18 },
  photoWrap: { height: 220, borderRadius: 12, overflow: 'hidden', backgroundColor: SCREEN_BACKGROUND, marginBottom: 12 },
  photo: { width: '100%', height: '100%' },
  photoLoading: { ...FILL, alignItems: 'center', justifyContent: 'center' },
  expand: { position: 'absolute', right: 10, bottom: 10, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
});
