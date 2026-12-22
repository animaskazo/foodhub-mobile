import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Linking from 'expo-linking';
import { Banknote, CircleCheck, Info, MapPin, Phone, User, Maximize2 } from 'lucide-react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from './ScreenHeader';
import DeliveryMap from './DeliveryMap';
import OrderInfoCard from './OrderInfoCard';
import WhatsAppIcon from './WhatsAppIcon';
import PhotoViewer from './PhotoViewer';
import { DeliverAction } from './DeliveryProof';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { fmtMoney, peekMyStore } from '../lib/store';
import { whatsappChatUrl } from '../lib/whatsapp';
import { amountToCollect, driverItems } from '../lib/delivery';

const time = iso => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

function Row({ Icon, children, action, last }) {
  return <View style={[s.row, !last && s.divider]}>
    <Icon size={17} color="#8E8E93" style={s.rowIcon} />
    <View style={s.rowBody}>{children}</View>
    {action}
  </View>;
}

// Contacto directo con el cliente mientras dura el reparto.
function ContactButtons({ order }) {
  const phone = String(order.customer_phone || '').trim();
  if (!phone) return null;
  const digits = phone.replace(/[^\d+]/g, '');
  const store = peekMyStore()?.org?.name || 'el local';
  const call = () => Linking.openURL(`tel:${digits}`).catch(() => Alert.alert('No se pudo llamar', 'Inténtalo de nuevo.'));
  const chat = () => {
    const url = whatsappChatUrl(phone, `Hola, soy el repartidor de ${store}. Voy con tu pedido ${order.order_number || ''}.`);
    if (!url) { Alert.alert('Teléfono no válido', 'El teléfono del cliente no tiene un formato válido.'); return; }
    Linking.openURL(url).catch(() => Alert.alert('No se pudo abrir WhatsApp', 'Revisa que WhatsApp esté instalado.'));
  };
  return <View style={s.contact}>
    <Pressable onPress={call} accessibilityRole="button" accessibilityLabel="Llamar al cliente"
      style={({ pressed }) => [s.contactButton, pressed && { opacity: 0.6 }]}>
      <Phone size={18} color="#111" /><Text style={s.contactText}>Llamar</Text>
    </Pressable>
    <Pressable onPress={chat} accessibilityRole="button" accessibilityLabel="Escribir al cliente por WhatsApp"
      style={({ pressed }) => [s.contactButton, pressed && { opacity: 0.6 }]}>
      <WhatsAppIcon size={18} /><Text style={s.contactText}>WhatsApp</Text>
    </Pressable>
  </View>;
}

// Detalle del pedido para el repartidor: el mapa primero; el cliente (nombre,
// teléfono, dirección y referencias) con llamada y WhatsApp; el total del pedido y,
// si falta pagar, cuánto cobrar. Entregado el pedido, ya no ve los datos del
// cliente: solo la hora y la foto.
export default function DriverOrderSheet({ order, onClose, onOrderUpdated }) {
  const insets = useSafeAreaInsets();
  const [photoOpen, setPhotoOpen] = useState(false);
  if (!order) return null;
  const delivered = order.status === 'delivered';
  const items = driverItems(order);
  const count = items.reduce((sum, item) => sum + item.qty, 0);
  const collect = amountToCollect(order);
  const address = String(order.delivery_address || '').trim();
  const status = delivered ? `Entregado a las ${time(order.delivered_at || order.updated_at || order.created_at)}`
    : order.driver_id ? `En camino${order.picked_up_at ? ` · tomado a las ${time(order.picked_up_at)}` : ''}`
      : 'Listo para retirar en el local';

  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    <View style={s.container}>
      <ScreenHeader title={order.order_number || 'Pedido'} subtitle={status} onClose={onClose} />
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        {delivered ? <>
          <OrderInfoCard title="Entrega">
            <Text style={s.secondary}>{status}. Los datos del cliente ya no se muestran.</Text>
            {order.delivery_photo_url ? <Pressable onPress={() => setPhotoOpen(true)} style={s.photoWrap}
              accessibilityRole="imagebutton" accessibilityLabel="Foto de la entrega. Toca para verla en pantalla completa">
              <Image source={{ uri: order.delivery_photo_url }} style={s.photo} contentFit="cover" transition={150} />
              <View style={s.expand}><Maximize2 size={14} color="#fff" /></View>
            </Pressable> : null}
          </OrderInfoCard>
          {photoOpen && <PhotoViewer uri={order.delivery_photo_url} label="Foto de la entrega" onClose={() => setPhotoOpen(false)} />}
        </> : <>
          {address ? <DeliveryMap address={address} height={260} flush /> : null}

          <OrderInfoCard title="Cliente">
            <Row Icon={User}><Text style={s.primary}>{String(order.customer_name || '').trim() || 'Cliente'}</Text></Row>
            {order.customer_phone ? <Row Icon={Phone}><Text style={s.primary} selectable>{order.customer_phone}</Text></Row> : null}
            <Row Icon={MapPin} last={!order.delivery_notes}>
              <Text style={s.primary}>{address || 'Dirección no especificada'}</Text>
            </Row>
            {order.delivery_notes ? <Row Icon={Info} last>
              <Text style={s.caption}>Referencia</Text>
              <Text style={s.primary}>{order.delivery_notes}</Text>
            </Row> : null}
            <ContactButtons order={order} />
          </OrderInfoCard>

          <View style={[s.collect, !collect && s.paid]} accessible
            accessibilityLabel={`Total del pedido ${fmtMoney(order.total)}. ${collect ? `Cobrar ${fmtMoney(collect)} al entregar` : 'Pagado'}`}>
            {collect ? <Banknote size={22} color="#8A5300" /> : <CircleCheck size={22} color="#187A3D" />}
            <View style={{ flex: 1 }}>
              <Text style={[s.collectLabel, !collect && { color: '#187A3D' }]}>{collect ? 'Cobrar al entregar' : 'Pagado'}</Text>
              <Text style={s.collectValue}>{fmtMoney(collect || order.total)}</Text>
            </View>
            {collect && collect !== Math.round(Number(order.total) || 0) ? <Text style={s.totalNote}>Total {fmtMoney(order.total)}</Text> : null}
          </View>

          <OrderInfoCard title={`Productos · ${count}`}>
            {items.map((item, index) => <View key={item.key} style={[s.item, index < items.length - 1 && s.divider]}>
              <View style={s.qty}><Text style={s.qtyText}>{item.qty}</Text></View>
              <View style={{ flex: 1 }}>
                <Text style={s.primary}>{item.name}</Text>
                {item.detail ? <Text style={s.secondary}>{item.detail}</Text> : null}
              </View>
            </View>)}
          </OrderInfoCard>
        </>}
      </ScrollView>
      {!delivered && <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <DeliverAction order={order} onOrderUpdated={onOrderUpdated} />
      </View>}
    </View>
  </Modal>;
}

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };
const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  content: { padding: 16, paddingBottom: 24 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 11 },
  rowIcon: { marginTop: 1 },
  rowBody: { flex: 1 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E5E5EA' },
  primary: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: '#000' },
  secondary: { fontSize: 13, lineHeight: 18, color: '#6E6E73', marginTop: 2 },
  caption: { fontSize: 12, color: '#8E8E93', fontWeight: '600', marginBottom: 2 },
  contact: { flexDirection: 'row', gap: 10, marginTop: 12 },
  contactButton: { flex: 1, minHeight: 48, borderRadius: 14, backgroundColor: SCREEN_BACKGROUND, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  contactText: { fontSize: 15, fontWeight: '600', color: '#111' },
  collect: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 12, backgroundColor: '#FFF4E0', marginBottom: 16 },
  collectLabel: { fontSize: 13, fontWeight: '600', color: '#8A5300' },
  paid: { backgroundColor: '#E8F5EC' },
  totalNote: { fontSize: 13, color: '#6E6E73' },
  collectValue: { fontSize: 24, fontWeight: '700', color: '#000', fontVariant: ['tabular-nums'] },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  qty: { minWidth: 30, height: 30, borderRadius: 9, paddingHorizontal: 6, backgroundColor: SCREEN_BACKGROUND, alignItems: 'center', justifyContent: 'center' },
  qtyText: { fontSize: 14, fontWeight: '800', color: '#3A3A3C' },
  footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: SCREEN_BACKGROUND, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2E2DE' },
  photoWrap: { height: 240, borderRadius: 12, overflow: 'hidden', backgroundColor: SCREEN_BACKGROUND, marginTop: 12 },
  photo: { ...FILL },
  expand: { position: 'absolute', right: 10, bottom: 10, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
});
