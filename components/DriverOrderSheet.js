import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Linking from 'expo-linking';
import { Banknote, CircleCheck, Navigation, Package, Wallet, Info, MapPin, Phone, User, Maximize2 } from 'lucide-react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from './ScreenHeader';
import DeliveryMap, { DeliveryMapScreen } from './DeliveryMap';
import OrderInfoCard from './OrderInfoCard';
import WhatsAppIcon from './WhatsAppIcon';
import PhotoViewer from './PhotoViewer';
import { DeliverAction } from './DeliveryProof';
import DoneOverlay from './DoneOverlay';
import OrderPaymentSheet from './OrderPaymentSheet';
import { paymentDetailsText } from '../lib/orderDetailPresentation';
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

// Pago, como un recibo: total, lo ya pagado y, separado por una línea, lo que hay
// que cobrar en grande. El color se reserva para el estado (cobrar o pagado) y
// siempre va con texto; sin bloques de color de fondo.
function PaymentCard({ order, collect, onRegister }) {
  const total = Math.round(Number(order.total) || 0);
  const paid = Math.max(0, total - collect);
  if (!collect) {
    return <View style={s.payCard} accessible accessibilityLabel={`Pedido pagado. Total ${fmtMoney(total)}. No hay que cobrar.`}>
      <View style={s.payRow}>
        <CircleCheck size={20} color="#1E8E3E" strokeWidth={2.2} />
        <Text style={s.payPaid}>Pagado</Text>
        <Text style={s.payAmount}>{fmtMoney(total)}</Text>
      </View>
      <Text style={s.payNote}>{paymentDetailsText(order).description || 'El cliente ya pagó'}. No tienes que cobrar nada.</Text>
    </View>;
  }
  return <View style={s.payCard} accessible
    accessibilityLabel={`Cobrar ${fmtMoney(collect)} al entregar. Total del pedido ${fmtMoney(total)}${paid ? `, ya pagado ${fmtMoney(paid)}` : ''}.`}>
    <View style={s.payLine}>
      <Text style={s.payLabel}>Total del pedido</Text>
      <Text style={s.payValue}>{fmtMoney(total)}</Text>
    </View>
    {paid > 0 && <View style={s.payLine}>
      <Text style={s.payLabel}>Ya pagado</Text>
      <Text style={s.payValue}>−{fmtMoney(paid)}</Text>
    </View>}
    <View style={s.payDivider} />
    <View style={s.payDue}>
      <View style={{ flex: 1 }}>
        <View style={s.payTag}>
          <Banknote size={14} color="#B25E00" strokeWidth={2.2} />
          <Text style={s.payTagText}>{order.status === 'delivered' ? 'Pago pendiente' : 'Por cobrar'}</Text>
        </View>
        <Text style={s.payDueHint}>{order.status === 'delivered' ? 'Entregado sin pago registrado. Regístralo si ya lo cobraste.' : 'Recibe el pago antes de marcar entregado.'}</Text>
      </View>
      <Text style={s.payDueAmount}>{fmtMoney(collect)}</Text>
    </View>
    {/* Al recibir el dinero: efectivo, tarjeta o transferencia. */}
    {onRegister && <Pressable onPress={onRegister} accessibilityRole="button"
      accessibilityLabel={`Registrar pago de ${fmtMoney(collect)}. Elige efectivo, tarjeta o transferencia`}
      style={({ pressed }) => [s.payButton, pressed && { opacity: 0.6 }]}>
      <Wallet size={18} color="#111" strokeWidth={2.2} />
      <Text style={s.payButtonText}>Registrar pago</Text>
    </Pressable>}
  </View>;
}

// Pedido entregado: CTA para escribir al cliente por WhatsApp (verde de WhatsApp) y,
// como secundario, ver la ubicación en el mapa de la app (con la ruta).
function DeliveredActions({ order, onShowMap }) {
  const phone = String(order.customer_phone || '').trim();
  const address = String(order.delivery_address || '').trim();
  if (!phone && !address) return null;
  const store = peekMyStore()?.org?.name || 'el local';
  const chat = () => {
    const url = whatsappChatUrl(phone, `Hola, soy el repartidor de ${store}. Te escribo por tu pedido ${order.order_number || ''}.`);
    if (!url) { Alert.alert('Teléfono no válido', 'El teléfono del cliente no tiene un formato válido.'); return; }
    Linking.openURL(url).catch(() => Alert.alert('No se pudo abrir WhatsApp', 'Revisa que WhatsApp esté instalado.'));
  };
  return <View style={s.actions}>
    {phone ? <Pressable onPress={chat} accessibilityRole="button" accessibilityLabel="Enviar WhatsApp al cliente"
      style={({ pressed }) => [s.whatsapp, pressed && { opacity: 0.8 }]}>
      <WhatsAppIcon size={20} color="#fff" /><Text style={s.whatsappText}>Enviar WhatsApp</Text>
    </Pressable> : null}
    {address ? <Pressable onPress={onShowMap} accessibilityRole="button" accessibilityLabel="Ver ubicación en el mapa"
      style={({ pressed }) => [s.secondaryButton, pressed && { opacity: 0.6 }]}>
      <Navigation size={18} color="#111" strokeWidth={2.2} /><Text style={s.secondaryText}>Ver ubicación</Text>
    </Pressable> : null}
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
// cliente detallado: un resumen (cliente, dirección, productos, total y pago) y la foto.
export default function DriverOrderSheet({ order, onClose, onOrderUpdated }) {
  const insets = useSafeAreaInsets();
  const [photoOpen, setPhotoOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [endCelebrate] = useState(() => () => setCelebrate(false));
  const [mapOpen, setMapOpen] = useState(false);
  const [closeMap] = useState(() => () => setMapOpen(false));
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
          {/* Entregado: resumen del pedido, contacto (WhatsApp y ubicación) y la foto. */}
          <OrderInfoCard title="Resumen">
            <Row Icon={User}><Text style={s.primary}>{String(order.customer_name || '').trim() || 'Cliente'}</Text></Row>
            <Row Icon={MapPin}><Text style={s.primary}>{address || 'Dirección no especificada'}</Text></Row>
            <Row Icon={Package} last>
              <Text style={s.primary}>{count} {count === 1 ? 'producto' : 'productos'} · {fmtMoney(order.total)}</Text>
              <Text style={s.secondary}>{items.map(item => `${item.qty} × ${item.name}`).join(', ')}</Text>
            </Row>
            <DeliveredActions order={order} onShowMap={() => setMapOpen(true)} />
          </OrderInfoCard>
          <PaymentCard order={order} collect={collect} onRegister={onOrderUpdated ? () => setPaying(true) : null} />
          {paying && <OrderPaymentSheet key={order.id} order={order} onClose={() => setPaying(false)} onSaved={onOrderUpdated} />}
          <OrderInfoCard title="Entrega">
            <Text style={s.secondary}>{status}{order.picked_up_at ? ` · tomado a las ${time(order.picked_up_at)}` : ''}</Text>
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

          <PaymentCard order={order} collect={collect} onRegister={onOrderUpdated ? () => setPaying(true) : null} />
          {paying && <OrderPaymentSheet key={order.id} order={order} onClose={() => setPaying(false)} onSaved={onOrderUpdated} />}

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
        <DeliverAction order={order} onOrderUpdated={onOrderUpdated} onDelivered={() => setCelebrate(true)} onNeedPayment={() => setPaying(true)} />
      </View>}
      {/* Mapa de un pedido entregado: fuera del scroll, un solo Modal. */}
      {mapOpen && <DeliveryMapScreen address={address} onClose={closeMap} />}
      {/* Entregado: check al centro sobre todo el detalle desenfocado. */}
      <DoneOverlay visible={celebrate} label="Entregado" color="#34C759" intensity={60} hold={1100} onDone={endCelebrate} />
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
  actions: { gap: 10, marginTop: 14 },
  whatsapp: { minHeight: 52, borderRadius: 14, backgroundColor: '#128C7E', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  whatsappText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  secondaryButton: { minHeight: 48, borderRadius: 14, backgroundColor: SCREEN_BACKGROUND, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryText: { fontSize: 16, fontWeight: '600', color: '#111', letterSpacing: -0.3 },
  contact: { flexDirection: 'row', gap: 10, marginTop: 12 },
  contactButton: { flex: 1, minHeight: 48, borderRadius: 14, backgroundColor: SCREEN_BACKGROUND, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  contactText: { fontSize: 15, fontWeight: '600', color: '#111' },
  payCard: { padding: 16, borderRadius: 12, backgroundColor: '#fff', marginBottom: 16 },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  payPaid: { flex: 1, fontSize: 17, fontWeight: '600', color: '#187A3D', letterSpacing: -0.3 },
  payAmount: { fontSize: 17, fontWeight: '600', color: '#000', fontVariant: ['tabular-nums'] },
  payNote: { fontSize: 13, color: '#6E6E73', marginTop: 4, marginLeft: 28 },
  payLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingVertical: 3 },
  payLabel: { fontSize: 15, color: '#6E6E73' },
  payValue: { fontSize: 15, color: '#3A3A3C', fontVariant: ['tabular-nums'] },
  payButton: { minHeight: 48, marginTop: 14, borderRadius: 14, backgroundColor: SCREEN_BACKGROUND, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  payButtonText: { fontSize: 16, fontWeight: '600', color: '#111', letterSpacing: -0.3 },
  payDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#E5E5EA', marginVertical: 12 },
  payDue: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  payTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  payTagText: { fontSize: 15, fontWeight: '700', color: '#B25E00', letterSpacing: -0.2 },
  payDueHint: { fontSize: 12, lineHeight: 16, color: '#8E8E93', marginTop: 3 },
  payDueAmount: { fontSize: 30, lineHeight: 34, fontWeight: '700', color: '#000', letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  qty: { minWidth: 30, height: 30, borderRadius: 9, paddingHorizontal: 6, backgroundColor: SCREEN_BACKGROUND, alignItems: 'center', justifyContent: 'center' },
  qtyText: { fontSize: 14, fontWeight: '800', color: '#3A3A3C' },
  footer: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: SCREEN_BACKGROUND, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E2E2DE' },
  photoWrap: { height: 240, borderRadius: 12, overflow: 'hidden', backgroundColor: SCREEN_BACKGROUND, marginTop: 12 },
  photo: { ...FILL },
  expand: { position: 'absolute', right: 10, bottom: 10, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
});
