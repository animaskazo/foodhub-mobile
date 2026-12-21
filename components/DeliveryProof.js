import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Camera, Maximize2 } from 'lucide-react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { BUTTON_PRIMARY } from '../lib/buttonTheme';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { canDeliver, mayHaveDeliveryPhoto } from '../lib/delivery';
import { captureDeliveryPhoto, deliveryPhotoUrl, uploadDeliveryPhoto, useDriverMode } from '../lib/driverMode';
import { updateOrderStatus } from '../lib/store';
import { useOrderExperience } from './OrderExperience';
import DoneOverlay from './DoneOverlay';
import PhotoViewer from './PhotoViewer';
import OrderInfoCard from './OrderInfoCard';

// Repartidor: botón principal del detalle. Pide la foto de la entrega, la sube y
// deja el pedido como entregado. Sin foto no se marca (la foto es el comprobante).
export function DeliverAction({ order, onOrderUpdated }) {
  const driver = useDriverMode();
  const experience = useOrderExperience();
  const [step, setStep] = useState(null); // 'photo' | 'saving'
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const finish = useCallback(() => setDone(false), []);
  if (!driver || !onOrderUpdated || !order || (!canDeliver(order) && !done)) return null;

  const deliver = async () => {
    setError('');
    setStep('photo');
    try {
      const photo = await captureDeliveryPhoto();
      if (!photo) { setStep(null); return; }
      setStep('saving');
      await uploadDeliveryPhoto(order.id, photo);
      if (experience) await experience.changeStatus(order, 'delivered', onOrderUpdated);
      else onOrderUpdated(await updateOrderStatus(order, 'delivered'));
      setStep(null);
      setDone(true);
    } catch (err) {
      setStep(null);
      setError(err.message || 'No se pudo marcar como entregado. Inténtalo de nuevo.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
  };

  const busy = !!step;
  return <View style={s.action}>
    {canDeliver(order) && <Pressable onPress={deliver} disabled={busy} accessibilityRole="button"
      accessibilityLabel={`Marcar entregado el pedido ${order.order_number || ''}. Abre la cámara para la foto de la entrega`}
      accessibilityState={{ busy, disabled: busy }}
      style={({ pressed }) => [s.button, pressed && { opacity: 0.75 }, busy && { opacity: 0.6 }]}>
      {busy ? <ActivityIndicator color="#fff" /> : <Camera size={20} color="#fff" />}
      <Text style={s.buttonText}>{step === 'saving' ? 'Guardando entrega…' : 'Marcar entregado'}</Text>
    </Pressable>}
    <Text style={[s.hint, error && s.error]} accessibilityLiveRegion="polite">
      {error || 'Toma una foto del pedido entregado como comprobante.'}
    </Text>
    <Modal visible={done} transparent animationType="none" presentationStyle="overFullScreen" statusBarTranslucent>
      <DoneOverlay visible={done} label="Entregado" onDone={finish} />
    </Modal>
  </View>;
}

// Admin y repartidor: la foto que dejó el repartidor al entregar. Si no hay foto
// (pedido entregado desde la web o sin repartidor), la tarjeta no aparece.
export function DeliveryPhoto({ order }) {
  if (!mayHaveDeliveryPhoto(order)) return null;
  const uri = `${deliveryPhotoUrl(order.id)}?v=${encodeURIComponent(order.delivered_at || order.status)}`;
  return <DeliveryPhotoCard key={uri} uri={uri} />;
}

function DeliveryPhotoCard({ uri }) {
  const [state, setState] = useState('loading'); // loading | ready | missing
  const [open, setOpen] = useState(false);
  if (state === 'missing') return null;
  return <OrderInfoCard title="Foto de la entrega">
    <Pressable onPress={() => state === 'ready' && setOpen(true)} accessibilityRole="imagebutton"
      accessibilityLabel="Foto de la entrega. Toca para verla en pantalla completa" style={s.photoWrap}>
      <Image source={{ uri }} style={s.photo} contentFit="cover" transition={150}
        onLoad={() => setState('ready')} onError={() => setState('missing')} />
      {state === 'loading' ? <View style={s.photoLoading}><ActivityIndicator color="#6E6E73" /></View>
        : <View style={s.expand}><Maximize2 size={14} color="#fff" /></View>}
    </Pressable>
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
  photoWrap: { height: 220, borderRadius: 12, overflow: 'hidden', backgroundColor: SCREEN_BACKGROUND, marginVertical: 12 },
  photo: { width: '100%', height: '100%' },
  photoLoading: { ...FILL, alignItems: 'center', justifyContent: 'center' },
  expand: { position: 'absolute', right: 10, bottom: 10, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
});
