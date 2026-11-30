import { BUTTON_RADIUS } from '../lib/buttonTheme';
import Image from './SkeletonImage';
import React, { useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, Alert } from 'react-native';
import * as Linking from 'expo-linking';
import WhatsAppIcon from './WhatsAppIcon';
import OrderNextAction from './OrderNextAction';
import OrderActionButton from './OrderActionButton';
import { useOrderExperience } from './OrderExperience';
import { orderWait, paymentState, nextOrderAction } from '../lib/orderExperience';
import { whatsappChatUrl, orderWhatsAppMessage } from '../lib/whatsapp';
import {
  User,
  ChevronDown,
  CalendarClock,
  Clock3,
  Info,
  MapPin,
  Banknote,
  CreditCard,
  ArrowLeftRight,
  Globe,
  MessageCircle,
} from 'lucide-react-native';
import {
  fmtMoney,
  STATUS_LABELS,
  ORDER_DOT,
  peekMyStore,
} from '../lib/store';
import { findCachedProductImage } from '../lib/pos';

const PAY_META = {
  cash: { label: 'Efectivo', Icon: Banknote, tint: '#34C759' },
  card: { label: 'Tarjeta', Icon: CreditCard, tint: '#007AFF' },
  transfer: { label: 'Transferencia', Icon: ArrowLeftRight, tint: '#5856D6' },
  online_gateway: { label: 'Online', Icon: Globe, tint: '#007AFF' },
  whatsapp_pay: { label: 'WhatsApp Pay', Icon: MessageCircle, tint: '#34C759' },
};

function InfoRow({ Icon, children, last, action }) {
  return (
    <View style={[styles.infoRow, last && styles.rowLast]}>
      <Icon size={17} color="#8E8E93" />
      <View style={styles.infoBody}>{children}</View>
      {action}
    </View>
  );
}

// Chip compacto: solo el icono con color, texto siempre negro (§16).
// Sin fondos de color: una sola superficie neutra por chip.
function DetailSection({ title, children, action }) {
  return <View style={styles.sectionCard}>
    <View style={styles.sectionHeading}>
      <Text style={[styles.sectionTitle, action && styles.sectionTitleInline]} accessibilityRole="header">{title}</Text>
      {action}
    </View>
    {children}
  </View>;
}

function Chip({ Icon, tint, dotColor, text, onPress, accessibilityLabel }) {
  const Container = onPress ? Pressable : View;
  return (
    <Container onPress={onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? accessibilityLabel || `Cambiar estado: ${text}` : undefined}
      style={onPress ? ({ pressed }) => [styles.chip, pressed && { opacity: 0.6 }] : styles.chip}>
      {dotColor ? <View style={[styles.statusDot, { backgroundColor: dotColor }]} /> : <Icon size={14} color={tint || '#000'} />}
      <Text style={styles.chipText} numberOfLines={1}>
        {text}
      </Text>
      {onPress && <ChevronDown size={14} color="#6E6E73" />}
    </Container>
  );
}

// Detalle de pedido guardado: estado editable y contacto del cliente.
// Jerarquía: resumen contextual arriba (estado, pago, entrega con
// icono), qué trae (detalle), quién/dónde (cliente).
// El monto vive solo abajo, en los totales fijados del sheet.
export default function OrderDetail({ order, onEditStatus, onOrderUpdated, onEditPayment }) {
  const experience = useOrderExperience();
  const items = order?.order_items || [];
  // Inyecta la foto del catálogo cacheado (el pedido solo trae
  // product_name). Si el catálogo aún no está en caché, null y
  // se pinta el fallback con la cantidad.
  const itemsWithImage = useMemo(
    () =>
      items.map((it) => ({
        ...it,
        image: findCachedProductImage(it.product_name),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [order?.id]
  );
  if (!order) return null;
  const paymentInfo = paymentState(order);
  const wait = orderWait(order, peekMyStore()?.org?.prep_time || 0, experience?.now);
  const showWait = wait && wait.label !== 'Programado';
  const canAdvance = !!onOrderUpdated && !!nextOrderAction(order.status);
  const statusLabel = STATUS_LABELS[order.status] || order.status;
  const paidPayments = (order.payments || []).filter(payment => payment.status === 'paid');
  const payment = paidPayments[0] || order.payments?.[0];
  const methods = new Set(paidPayments.map(payment => payment.method));
  const payMeta = methods.size > 1 ? { label: 'Pago mixto', Icon: ArrowLeftRight, tint: '#007AFF' } : (payment && PAY_META[payment.method]) || {
    label: (payment && payment.method) || 'Sin pago',
    Icon: Info,
    tint: '#8E8E93',
  };
  const paymentMethodLabel = methods.size > 1
    ? [...methods].map(method => PAY_META[method]?.label || method).join(' y ')
    : payMeta.label;
  const paymentDescription = payment?.method
    ? `${paymentInfo.key === 'paid' || paymentInfo.paid > 0 ? 'El cliente pagó con' : 'Medio de pago:'} ${paymentMethodLabel}`
    : 'Medio de pago por confirmar';
  const count = items.reduce((acc, it) => acc + Number(it.quantity || 0), 0);
  const canRegisterPayment = onEditPayment && ['pending', 'partial'].includes(paymentInfo.key) && !['cancelled', 'refunded'].includes(order.status);
  const isDelivery = (order.delivery_type || order.order_type) === 'delivery';

  const scheduled = order.scheduled_at
    ? new Date(order.scheduled_at).toLocaleString('es-CL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const contactCustomer = async () => {
    const url = whatsappChatUrl(order.customer_phone, orderWhatsAppMessage(order));
    if (!url) {
      Alert.alert('Teléfono no válido', 'El teléfono debe incluir un número válido y su código de país.');
      return;
    }
    try { await Linking.openURL(url); }
    catch { Alert.alert('No se pudo abrir WhatsApp', 'Inténtalo de nuevo o revisa que WhatsApp esté instalado.'); }
  };

  return (
    <View style={styles.container}>
      <DetailSection title="Estado del pedido" action={
        <Chip dotColor={ORDER_DOT[order.status] || '#C7C7CC'} text={statusLabel} onPress={onEditStatus} />
      }>
      {scheduled ? (
        <View style={styles.scheduled}>
          <CalendarClock size={16} color="#3A3A3C" />
          <Text style={styles.scheduledText}>Programado: {scheduled}</Text>
        </View>
      ) : null}

      {(showWait || canAdvance) && <View style={styles.progress}>
        {showWait && <View style={styles.waitRow}>
          <Clock3 size={17} color={wait.late ? '#B42318' : '#6E6E73'} />
          <Text style={[styles.wait, wait.late && styles.late]}>{wait.label}</Text>
        </View>}
        <OrderNextAction order={order} onSaved={onOrderUpdated} secondary contained />
      </View>}
      </DetailSection>
      <DetailSection title="Estado del pago">
        <Text style={[styles.paymentState, { color: paymentInfo.color }]}>{paymentInfo.key === 'paid' ? 'Pago completado' : ['pending', 'partial'].includes(paymentInfo.key) ? 'Pago pendiente' : paymentInfo.label}</Text>
        <Text style={styles.secondary}>{paymentDescription}</Text>
        {canRegisterPayment && <View style={styles.actionSpace}>
          <OrderActionButton label="Registrar pago" Icon={Banknote} secondary onPress={onEditPayment}
            accessibilityLabel="Registrar pago y seleccionar forma de pago" />
        </View>}
      </DetailSection>
      {/* Qué trae */}
      <DetailSection title={`Productos del pedido · ${count}`}>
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
            <Text style={styles.rowTotal}>{fmtMoney(it.total_price)}</Text>
          </View>
        ))}
      </DetailSection>

      {/* Quién / dónde */}
        <DetailSection title="Información del cliente">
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
                last={!order.delivery_notes && !order.notes}
              >
                <Text style={styles.primary}>Despacho a domicilio</Text>
                <Text style={styles.secondary}>
                  {order.delivery_address || 'Dirección no especificada'}
                </Text>
              </InfoRow>
            ) : null}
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
        </DetailSection>
    </View>
  );
}

const styles = StyleSheet.create({
  wait: { flex: 1, fontSize: 13, lineHeight: 19, color: '#6E6E73' },
  late: { color: '#B42318', fontWeight: '600' },
  sectionCard: { padding: 14, borderRadius: 14, backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E5EA', marginBottom: 16 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 },
  sectionTitleInline: { flex: 1 },
  sectionTitle: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#111' },
  progress: { marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5EA', paddingTop: 12, gap: 8 },
  waitRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionSpace: { marginTop: 8 },
  paymentState: { fontSize: 16, lineHeight: 23, fontWeight: '600' },
  container: { paddingBottom: 8 },
  scheduled: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 0,
    marginBottom: 12,
  },
  scheduledText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#000',
    flex: 1,
    textTransform: 'capitalize',
  },
  whatsapp: { borderRadius: BUTTON_RADIUS,  width: 44, height: 44, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  chips: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 0,
  },
  statusDot: { width: 12, height: 12, borderRadius: 6 },
  chip: { borderRadius: BUTTON_RADIUS,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',

    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chipText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: '#000',
    letterSpacing: -0.1,
  },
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
    backgroundColor: '#F7F7F7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBadgeText: { fontSize: 13, fontWeight: '800', color: '#3A3A3C' },
  thumbWrap: { width: 44, height: 44, marginRight: 2 },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F7F7F7',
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
});
