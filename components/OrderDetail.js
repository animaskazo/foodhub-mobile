import OrderInfoCard from './OrderInfoCard';
import { lineOriginalTotal } from '../lib/discountReport';
import OrderStateCard from './OrderStateCard';
import OrderPaymentCard from './OrderPaymentCard';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import DeliveryMap from './DeliveryMap';
import { DeliveryInfo } from './DeliveryProof';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import Image from './SkeletonImage';
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, Alert } from 'react-native';
import * as Linking from 'expo-linking';
import WhatsAppIcon from './WhatsAppIcon';
import { whatsappChatUrl, orderWhatsAppMessage } from '../lib/whatsapp';
import {
  User,
  Info,
  MapPin,
  MapPinned,
} from 'lucide-react-native';
import {
  fmtMoney,
  peekMyStore,
} from '../lib/store';
import { orderItemImage } from '../lib/newOrderAlerts';

function InfoRow({ Icon, children, last, action }) {
  return (
    <View style={[styles.infoRow, last && styles.rowLast]}>
      <Icon size={17} color="#8E8E93" />
      <View style={styles.infoBody}>{children}</View>
      {action}
    </View>
  );
}

// Detalle de pedido guardado: estado editable y contacto del cliente.
// Jerarquía: resumen contextual arriba (estado, pago, entrega con
// icono), qué trae (detalle), quién/dónde (cliente).
// El monto vive solo abajo, en los totales fijados del sheet.
export default function OrderDetail({ order, onEditStatus, onOrderUpdated, onEditPayment }) {
  const items = order?.order_items || [];
  // Inyecta la foto del catálogo cacheado (el pedido solo trae
  // product_name). Si el catálogo aún no está en caché, null y
  // se pinta el fallback con la cantidad.
  const itemsWithImage = useMemo(
    () =>
      (order?.order_items || []).map((it) => ({
        ...it,
        image: orderItemImage(it),
      })),
    // Se recalcula cuando llegan los productos (el pedido puede abrirse antes con lo de la tarjeta).
    [order?.order_items]
  );
  if (!order) return null;
  const count = items.reduce((acc, it) => acc + Number(it.quantity || 0), 0);
  const isDelivery = (order.delivery_type || order.order_type) === 'delivery';

  const contactCustomer = async () => {
    const url = whatsappChatUrl(order.customer_phone, orderWhatsAppMessage(order));
    if (!url) {
      Alert.alert('Teléfono no válido', 'El teléfono debe incluir un número válido y su código de país.');
      return;
    }
    try { await Linking.openURL(url); }
    catch { Alert.alert('No se pudo abrir WhatsApp', 'Inténtalo de nuevo o revisa que WhatsApp esté instalado.'); }
  };

  const deliveryAddress = String(order.delivery_address || '').trim();
  const openDeliveryMap = async () => {
    if (!deliveryAddress) return;
    try {
      await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(deliveryAddress)}`);
    } catch {
      Alert.alert('No se pudo abrir el mapa', 'Inténtalo de nuevo para ver la dirección de entrega.');
    }
  };

  return (
    <View style={styles.container}>
      <OrderStateCard order={order} prepMinutes={peekMyStore()?.org?.prep_time || 0} onEditStatus={onEditStatus} onOrderUpdated={onOrderUpdated} />
      <OrderPaymentCard order={order} onEditPayment={onEditPayment} />
      {/* Qué trae */}
      <OrderInfoCard title={`Productos del pedido · ${count}`}>
        {itemsWithImage.map((it, i) => (
          <View
            key={i}
            style={[styles.row, i === itemsWithImage.length - 1 && styles.rowLast]}
          >
            {it.image ? (
              <View style={styles.thumbWrap}>
                <Image source={{ uri: it.image }} style={styles.thumb} />
                <View style={styles.qtyOverlay}>
                  <Text style={styles.qtyOverlayText}>{it.quantity}</Text>
                </View>
              </View>
            ) : (
              <View style={styles.qtyBadge}>
                <Text style={styles.qtyBadgeText}>{it.quantity}</Text>
              </View>
            )}
            <View style={styles.rowInfo}>
              <Text style={styles.rowName}>{it.product_name}</Text>
              <Text style={styles.rowUnit}>{fmtMoney(it.unit_price)} c/u</Text>
            </View>
            <View style={styles.rowAmounts}>
              {lineOriginalTotal(it) ? <Text style={styles.rowBefore} accessibilityLabel={`Antes ${fmtMoney(lineOriginalTotal(it))}`}>{fmtMoney(lineOriginalTotal(it))}</Text> : null}
              <Text style={styles.rowTotal}>{fmtMoney(it.total_price)}</Text>
              {lineOriginalTotal(it) ? <Text style={styles.rowOffer}>{it.discount_source === 'category' ? 'Oferta de categoría' : 'Oferta'}</Text> : null}
            </View>
          </View>
        ))}
      </OrderInfoCard>

      {/* Quién / dónde */}
        <OrderInfoCard title="Información del cliente">
            {order.customer_name || order.customer_phone ? (
              <InfoRow
                Icon={User}
                action={String(order.customer_phone || '').trim() ? <Pressable onPress={contactCustomer}
                  accessibilityRole="button" accessibilityLabel={`Contactar por WhatsApp a ${order.customer_name || 'cliente'}`}
                  style={({ pressed }) => [styles.whatsapp, pressed && { opacity: 0.6 }]}>
                  <WhatsAppIcon />
                </Pressable> : null}
                last={!isDelivery && !order.delivery_notes && !order.notes}
              >
                <Text style={styles.primary}>{order.customer_name || 'Cliente'}</Text>
                {order.customer_phone ? (
                  <Text style={styles.secondary}>{order.customer_phone}</Text>
                ) : null}
              </InfoRow>
            ) : <Text style={styles.secondary}>No hay datos de contacto registrados.</Text>}
            {isDelivery ? (
              <InfoRow
                Icon={MapPin}
                action={deliveryAddress ? <Pressable onPress={openDeliveryMap}
                  accessibilityRole="button" accessibilityLabel={`Abrir en el mapa: ${deliveryAddress}`}
                  style={({ pressed }) => [styles.whatsapp, pressed && { opacity: 0.6 }]}>
                  <MapPinned size={24} color="#111" />
                </Pressable> : null}
                last={!order.delivery_notes && !order.notes}
              >
                <Text style={styles.primary}>Despacho a domicilio</Text>
                <Text style={styles.secondary}>
                  {order.delivery_address || 'Dirección no especificada'}
                </Text>
              </InfoRow>
            ) : null}
            {isDelivery && <DeliveryMap address={deliveryAddress} />}
            {order.delivery_notes ? (
              <InfoRow Icon={Info} last={!order.notes}>
                <Text style={styles.smallLabel}>Referencia de entrega</Text>
                <Text style={styles.primary}>{order.delivery_notes}</Text>
              </InfoRow>
            ) : null}
            {order.notes ? (
              <InfoRow Icon={Info} last>
                <Text style={styles.smallLabel}>Nota del cliente</Text>
                <Text style={styles.primary}>{order.notes}</Text>
              </InfoRow>
            ) : null}
        </OrderInfoCard>
      <DeliveryInfo key={order.delivery_photo_url || 'none'} order={order} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingBottom: 8 },
  whatsapp: { borderRadius: BUTTON_RADIUS,  width: 44, height: 44, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  // Etiquetas de sección pequeñas: jerarquía por peso, no por tamaño (§15).
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#8E8E93',
    marginLeft: 4,
    marginBottom: 6,
  },
  group: {
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingLeft: 14,
    overflow: 'hidden',
    marginBottom: 20,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 11,
    paddingRight: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
  },
  infoBody: { flex: 1 },
  primary: { fontSize: 15, fontWeight: '600', color: '#000' },
  secondary: { fontSize: 13, color: '#6E6E73', marginTop: 2, lineHeight: 18 },
  smallLabel: { fontSize: 11, color: '#8E8E93', fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingRight: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
  },
  rowLast: { borderBottomWidth: 0 },
  qtyBadge: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: SCREEN_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBadgeText: { fontSize: 13, fontWeight: '800', color: '#3A3A3C' },
  thumbWrap: { width: 44, height: 44, marginRight: 2 },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: SCREEN_BACKGROUND,
  },
  qtyOverlay: {
    position: 'absolute',
    right: -6,
    bottom: -6,
    backgroundColor: '#000',
    borderRadius: 999,
    minWidth: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderWidth: 2,
    borderColor: '#fff',
  },
  qtyOverlayText: { fontSize: 11, fontWeight: '800', color: '#fff' },
  rowInfo: { flex: 1, marginLeft: 10, marginRight: 8 },
  rowName: { fontSize: 14, fontWeight: '600', color: '#000' },
  rowUnit: { fontSize: 12, color: '#8E8E93', marginTop: 2 },
  rowTotal: { fontSize: 14, fontWeight: '700', color: '#000' },
  rowAmounts: { alignItems: 'flex-end' },
  rowBefore: { fontSize: 12, color: '#8E8E93', textDecorationLine: 'line-through' },
  rowOffer: { fontSize: 11, fontWeight: '600', color: '#1E8E3E', marginTop: 1 },
});
