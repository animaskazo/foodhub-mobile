import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { ACCENT_BLUE } from '../lib/colors';
import CouponSheet from '../components/CouponSheet';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import ScreenHeader from '../components/ScreenHeader';
import Image from '../components/SkeletonImage';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  Alert,
  Pressable,
} from 'react-native';
import { X, Ticket, ChevronRight, Trash2, ShoppingBag, Calculator } from 'lucide-react-native';
import { CUSTOM_AMOUNT_NAME, isCustomLine } from '../lib/customAmount';
import * as Haptics from 'expo-haptics';
import { fmtMoney } from '../lib/store';
import { orderTotalSummary } from '../lib/orderTotal';
import { formatOrderDate } from '../lib/orderDate';
import OrderDetail from '../components/OrderDetail';
import { orderTip } from '../lib/tips';
import OrderStatusSheet from '../components/OrderStatusSheet';
import OrderPaymentSheet from '../components/OrderPaymentSheet';
import { OrderStatusNotice } from '../components/OrderExperience';
import ProductSelectionSummary from '../components/ProductSelectionSummary';

// Detalle del pedido en pageSheet (componente original).
// En modo lectura (readOnly) muestra un pedido ya creado:
// sin steppers ni botón continuar.
// En modo venta: productos con steppers y abajo el resumen
// simplificado (conteo + cupón) con la acción Continuar.
export default function CartSheet({
  visible,
  onClose,
  lines,
  taxRate = 0.19,
  onChangeQty,
  onClearCart,
  onCheckout,
  coupon = null,
  discount = 0,
  onApplyCoupon,
  onRemoveCoupon,
  readOnly = false,
  title,
  totalOverride,
  subtotalOverride,
  discountOverride,
  order,
  onOrderUpdated,
  onEdit,
  canEdit,
  editor,
  tableName,
  isTable = false,
  tableTotal,
  tableSaveTotal,
  onChangeTable,
  onSaveTableOrder,
  tableSaveBusy = false,
  hideCoupon = false,
}) {
  const [totalPanelHeight, setTotalPanelHeight] = useState(220);
  const linesTotal = lines.reduce((acc, l) => acc + l.price * l.qty, 0);
  const total = totalOverride ?? Math.max(0, linesTotal - (discountOverride ?? discount));
  const orderSummary = order ? orderTotalSummary(order) : null;
  const orderDate = order ? formatOrderDate(order.created_at) : '';
  const [editingStatus, setEditingStatus] = useState(false);
  const [editingPayment, setEditingPayment] = useState(false);
  const [showCouponInput, setShowCouponInput] = useState(false);
  const closeDetail = () => { setEditingStatus(false); setEditingPayment(false); setShowCouponInput(false); onClose(); };
  const clearCart = () => Alert.alert('¿Limpiar carrito?', 'Se quitarán los productos y el cupón de esta venta.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Limpiar', style: 'destructive', onPress: async () => { try { await onClearCart?.(); } catch { Alert.alert('No se pudo guardar el cambio', 'Revisa el carrito antes de continuar.'); } } },
  ]);

  // Una fila de producto; qty es la parte que se muestra (nueva o ya enviada).
  const renderLine = (l, qty, { last, editable, fresh = false, keySuffix = '' }) => (
              <View
                key={l.id + keySuffix}
                style={[styles.row, last && styles.rowLast]}
              >
                {fresh ? <View style={styles.newBar} /> : null}
                {isCustomLine(l) ? (
                  <View style={[styles.thumb, styles.thumbFallback]}>
                    <Calculator size={20} color="#6E6E73" />
                  </View>
                ) : l.image ? (
                  <Image source={{ uri: l.image }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, styles.thumbFallback]}>
                    <Text style={styles.thumbText}>
                      {(l.name || '?').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={styles.lineInfo}>
                  <Text style={styles.lineName} numberOfLines={2}>
                    {l.name}
                  </Text>
                  {isCustomLine(l) ? (l.name !== CUSTOM_AMOUNT_NAME ? <Text style={styles.customTag}>Monto libre</Text> : null)
                    : <ProductSelectionSummary line={l} />}
                  <Text style={styles.lineUnit}>
                    {fmtMoney(l.price * qty)}
                    {l.discountUnit > 0 && l.listPrice ? <Text style={styles.lineBefore}>{`  ${fmtMoney(l.listPrice * qty)}`}</Text> : null}
                  </Text>
                  {editable && onEdit && canEdit?.(l) ? <TouchableOpacity style={styles.edit} onPress={() => onEdit(l)} accessibilityRole="button" accessibilityLabel={`Editar ${l.name}`}>
                    <Text style={styles.editText}>Editar</Text>
                  </TouchableOpacity> : null}
                </View>
                {!editable ? (
                  <Text style={styles.qtyStatic}>{qty} u.</Text>
                ) : (
                  <View style={styles.stepper}>
                    <TouchableOpacity
                      onPress={() => onChangeQty(l.id, -1)}
                      style={styles.step}
                    >
                      <Text style={styles.stepText}>−</Text>
                    </TouchableOpacity>
                    <Text style={styles.lineQty}>{qty}</Text>
                    <TouchableOpacity
                      onPress={() => onChangeQty(l.id, 1)}
                      style={styles.step}
                    >
                      <Text style={styles.stepText}>+</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={closeDetail}
      onDismiss={() => { setEditingStatus(false); setEditingPayment(false); setShowCouponInput(false); }}
    >
      <View style={styles.container}>
        <ScreenHeader title={title ?? 'Pedido'} onClose={closeDetail} trailing={!readOnly && onClearCart && <TouchableOpacity onPress={clearCart} disabled={!lines.length} accessibilityRole="button" accessibilityLabel="Limpiar carrito" style={{ width: 44, height: 56, alignItems: 'center', justifyContent: 'center', opacity: lines.length ? 1 : 0.35 }}><Trash2 size={21} color="#111" /></TouchableOpacity>} />

        {tableName ? <Pressable onPress={onChangeTable} accessibilityRole="button"
          accessibilityLabel={isTable ? `${tableName}, cuenta ${fmtMoney(tableTotal || 0)}. Cambiar mesa` : 'Venta directa, sin mesa. Elegir mesa'}
          style={({ pressed }) => [styles.tableContext, pressed && styles.tableContextPressed]}>
          <View style={[styles.tableBadge, isTable && styles.tableBadgeOn]}>
            {isTable
              ? <Text style={styles.tableBadgeText} numberOfLines={1} adjustsFontSizeToFit>{String(tableName).match(/\d+/)?.[0] ?? String(tableName).slice(0, 2).toUpperCase()}</Text>
              : <ShoppingBag size={18} color="#111" />}
          </View>
          <View style={styles.tableContextText}>
            <Text style={styles.tableContextName} numberOfLines={1}>{tableName}</Text>
            <Text style={styles.tableContextDetail} numberOfLines={1}>{isTable ? `Cuenta ${fmtMoney(tableTotal || 0)}` : 'Sin mesa asignada'}</Text>
          </View>
          <Text style={styles.tableContextAction}>{isTable ? 'Cambiar' : 'Elegir mesa'}</Text>
        </Pressable> : null}


        {readOnly && order ? (
          <ScrollView
            style={styles.body}
            contentContainerStyle={[styles.bodyContent, readOnly && order && { paddingBottom: totalPanelHeight + 16 }]}
            showsVerticalScrollIndicator={false}
          >
            <OrderDetail order={order} onOrderUpdated={onOrderUpdated} onEditStatus={onOrderUpdated ? () => setEditingStatus(true) : undefined}
              onEditPayment={onOrderUpdated ? () => setEditingPayment(true) : undefined} />
          </ScrollView>
        ) : (
        <>
        {/* Título fijo: los productos se desplazan debajo. */}
        <Text style={[styles.section, styles.sectionFixed]} accessibilityRole="header">Productos</Text>
        {/* La tarjeta es el marco fijo y recorta el scroll: las esquinas
            redondeadas se mantienen mientras los productos se desplazan. */}
        <View style={styles.listFrame}>
        <View style={[styles.group, styles.groupFrame]}>
        <ScrollView
          style={styles.groupScroll}
          showsVerticalScrollIndicator={false}
        >
            {lines.length === 0 && (
              <Text style={styles.empty}>El pedido está vacío.</Text>
            )}
            {(() => {
              // En una mesa se separa lo que aún no se envía a cocina de lo ya enviado.
              if (!isTable || readOnly) return lines.map((l, i) => renderLine(l, l.qty, { last: i === lines.length - 1, editable: !readOnly }));
              const fresh = lines.map(line => ({ line, qty: line.qty - (line.savedQty || 0) })).filter(entry => entry.qty > 0);
              const sent = lines.map(line => ({ line, qty: Math.min(line.qty, line.savedQty || 0) })).filter(entry => entry.qty > 0);
              const units = entries => entries.reduce((sum, entry) => sum + entry.qty, 0);
              return <>
                {fresh.length > 0 && <View style={styles.subhead} accessibilityRole="header">
                  <View style={styles.newDot} />
                  <Text style={[styles.subheadText, styles.subheadNew]}>Por enviar a cocina · {units(fresh)}</Text>
                </View>}
                {fresh.map((entry, i) => renderLine(entry.line, entry.qty, { last: i === fresh.length - 1, editable: true, fresh: true }))}
                {sent.length > 0 && <View style={[styles.subhead, fresh.length > 0 && styles.subheadDivider]} accessibilityRole="header">
                  <Text style={styles.subheadText}>En cocina · {units(sent)}</Text>
                </View>}
                {sent.map((entry, i) => renderLine(entry.line, entry.qty, { last: i === sent.length - 1, editable: false, keySuffix: ':sent' }))}
              </>;
            })()}
        </ScrollView>
        </View>
        </View>
        </>
        )}

        {readOnly && order ? (
          <View onLayout={event => setTotalPanelHeight(event.nativeEvent.layout.height + 24)} style={styles.pinnedTotals}>
            <View style={[styles.pinnedRow, styles.pinnedGrandRow]}>
              <Text style={styles.pinnedGrandLabel}>Total del pedido</Text>
              <Text style={styles.pinnedGrandValue}>{fmtMoney(order.total)}</Text>
            </View>
            {orderTip(order) > 0 && <View style={[styles.pinnedRow, styles.pinnedGrandRow]}>
              <Text style={styles.pinnedLabel}>Propina (no incluida en el total)</Text>
              <Text style={styles.pinnedValue}>{fmtMoney(orderTip(order))}</Text>
            </View>}
            {orderSummary.deliveryLabel === 'Delivery' && <View style={[styles.pinnedRow, styles.pinnedGrandRow]}>
              <Text style={styles.pinnedLabel}>Delivery</Text>
              <Text style={styles.pinnedValue}>{fmtMoney(orderSummary.deliveryFee)}</Text>
            </View>}
            {/* Salida explícita (wayfinding §16): nunca atrapar al usuario.
                Feedback instantáneo al presionar (§1) con activeOpacity. */}
            <TouchableOpacity
              onPress={closeDetail}
              activeOpacity={0.7}
              style={styles.closeInline}
              accessibilityRole="button"
              accessibilityLabel="Cerrar detalle del total"
              accessibilityHint="Cierra el detalle del pedido y vuelve a la lista"
            >
              <Text style={styles.closeInlineText}>Cerrar</Text>
            </TouchableOpacity>
            <Text style={styles.orderDate} accessibilityLabel={`Fecha del pedido: ${orderDate}`}>
              {orderDate}
            </Text>
          </View>
        ) : null}

        {!readOnly && lines.length > 0 && (
          <View style={styles.checkout}>
            {hideCoupon ? null : coupon ? (
              <View style={styles.couponSlim}>
                <Ticket size={15} color="#000" />
                <Text style={styles.couponCode}>{coupon.code}</Text>
                <Text style={styles.couponDiscount}>−{fmtMoney(discount)}</Text>
                <TouchableOpacity
                  onPress={() => {
                    onRemoveCoupon?.();
                    setShowCouponInput(false);
                  }}
                  hitSlop={8}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar cupón ${coupon.code}`}
                  style={styles.couponRemove}
                >
                  <X size={14} color="#8E8E93" strokeWidth={2.5} />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.couponSlimBtn}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setShowCouponInput(true);
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Agregar cupón"
              >
                <Ticket size={15} color="#000" />
                <Text style={styles.couponText}>Agregar cupón</Text>
                <ChevronRight size={15} color="#C7C7CC" />
              </TouchableOpacity>
            )}
            {onSaveTableOrder ? <TouchableOpacity
              style={[styles.saveTable, tableSaveBusy && styles.disabled]}
              onPress={onSaveTableOrder}
              activeOpacity={0.7}
              disabled={tableSaveBusy}
              accessibilityRole="button"
              accessibilityLabel="Enviar productos añadidos a cocina"
            ><Text style={styles.saveTableText}>{tableSaveBusy ? 'Guardando…' : `Enviar a cocina · ${fmtMoney(tableSaveTotal || 0)}`}</Text></TouchableOpacity> : null}
            <TouchableOpacity
              style={styles.pay}
              onPress={onCheckout}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={isTable ? `Cobrar cuenta de ${tableName}, ${fmtMoney(tableTotal || 0)}` : `Continuar al cobro, ${fmtMoney(total)}`}
            >
              <Text style={styles.payText}>{isTable ? `Cobrar cuenta · ${fmtMoney(tableTotal || 0)}` : `Continuar · ${fmtMoney(total)}`}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.cancel}
              onPress={closeDetail}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Cancelar y seguir vendiendo"
            >
              <Text style={styles.cancelText}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        )}
        {visible && showCouponInput && !readOnly && <CouponSheet onClose={() => setShowCouponInput(false)} onApply={onApplyCoupon} />}
        {editor}
        {visible && readOnly && order && <OrderStatusNotice orderId={order.id} overlay />}
        {visible && readOnly && editingStatus && order && <OrderStatusSheet key={order.id} order={order}
          onClose={() => setEditingStatus(false)} onSaved={onOrderUpdated} />}
        {visible && readOnly && editingPayment && order && <OrderPaymentSheet key={order.id} order={order}
          onClose={() => setEditingPayment(false)} onSaved={onOrderUpdated} />}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  customTag: { fontSize: 12, lineHeight: 18, color: '#6E6E73', marginTop: 1 },
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND, paddingTop: 0 },
  tableContext: { marginHorizontal: 16, marginTop: 12, minHeight: 60, borderRadius: 18, backgroundColor: '#FFF', paddingLeft: 10, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  tableContextPressed: { backgroundColor: '#EDEDEA' },
  tableBadge: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F1EE', alignItems: 'center', justifyContent: 'center' },
  tableBadgeOn: { backgroundColor: ACCENT_BLUE },
  tableBadgeText: { color: '#FFF', fontSize: 15, fontWeight: '700', letterSpacing: -0.2, fontVariant: ['tabular-nums'], paddingHorizontal: 4 },
  tableContextText: { flex: 1, minWidth: 0 },
  tableContextName: { color: '#111', fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
  tableContextDetail: { color: '#6E6E73', fontSize: 13, marginTop: 2, fontVariant: ['tabular-nums'] },
  tableContextAction: { color: ACCENT_BLUE, fontSize: 15, fontWeight: '600' },
  saveTable: { borderRadius: BUTTON_RADIUS, height: 48, alignItems: 'center', justifyContent: 'center', marginBottom: 8, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#D8D8DD' },
  saveTableText: { color: '#111', fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.55 },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#C7C7CC',
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  title: { fontSize: 28, fontWeight: '800', color: '#000', letterSpacing: -0.5 },
  close: { borderRadius: BUTTON_RADIUS,
    width: 30,
    height: 30,

    backgroundColor: '#E3E3E8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: { fontSize: 13, color: '#8E8E93', paddingHorizontal: 20, marginTop: 2 },
  body: { flex: 1 },
  bodyContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 },
  sectionFixed: { marginLeft: 20, marginRight: 20, marginTop: 16 },
  listFrame: { flex: 1, paddingHorizontal: 16, paddingBottom: 16 },
  groupFrame: { flexShrink: 1, marginBottom: 0 },
  groupScroll: { flexGrow: 0 },
  section: {
    fontSize: 15,
    fontWeight: '700',
    color: '#000',
    marginLeft: 4,
    marginBottom: 8,
    marginTop: 4,
  },
  group: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    borderRadius: 14,
    paddingLeft: 14,
    overflow: 'hidden',
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 18,
    paddingRight: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
  },
  rowLast: { borderBottomWidth: 0 },
  empty: { padding: 16, paddingLeft: 2, color: '#8E8E93', fontSize: 14 },
  thumb: { width: 52, height: 52, borderRadius: 13, backgroundColor: SCREEN_BACKGROUND },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  thumbText: { fontSize: 18, fontWeight: '800', color: '#C7C7CC' },
  lineInfo: { flex: 1, marginLeft: 16, marginRight: 16 },
  lineName: { fontSize: 15, fontWeight: '600', color: '#000' },
  lineVariant: { fontSize: 12, color: '#8E8E93', marginTop: 1 },
  lineUnit: { fontSize: 13, color: '#8E8E93', marginTop: 2 },
  lineBefore: { fontSize: 13, fontWeight: '400', color: '#8E8E93', textDecorationLine: 'line-through' },
  edit: { borderRadius: BUTTON_RADIUS,  minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: 12 },
  editText: { fontSize: 13, fontWeight: '600', color: '#000', textDecorationLine: 'underline' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  step: { borderRadius: BUTTON_RADIUS,
    backgroundColor: SCREEN_BACKGROUND,
    width: 32,
    height: 32,

    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 17, fontWeight: '700', color: '#000' },
  lineQty: { fontSize: 15, fontWeight: '700', minWidth: 24, textAlign: 'center' },
  qtyStatic: { fontSize: 13, fontWeight: '600', color: '#8E8E93' },
  subhead: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 16, paddingBottom: 2, paddingRight: 14 },
  subheadDivider: { marginTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E5E5EA' },
  subheadText: { fontSize: 13, fontWeight: '600', color: '#6E6E73', letterSpacing: 0.2, textTransform: 'uppercase', fontVariant: ['tabular-nums'] },
  subheadNew: { color: ACCENT_BLUE },
  newDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: ACCENT_BLUE },
  newBar: { position: 'absolute', left: -14, top: 18, bottom: 18, width: 3, borderTopRightRadius: 2, borderBottomRightRadius: 2, backgroundColor: ACCENT_BLUE },
  // Bloque inferior fijo: resumen con presencia + acciones.
  checkout: {
    paddingHorizontal: 16,
    paddingTop: 0,
    paddingBottom: 28,
    backgroundColor: SCREEN_BACKGROUND,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E5EA',
  },
  // Acceso al cupón: botón pequeño sobre las acciones.
  couponSlimBtn: { borderRadius: BUTTON_RADIUS,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    marginBottom: 8,
  },
  couponSlim: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    marginBottom: 8,
  },
  couponText: { fontSize: 14, fontWeight: '600', color: '#000' },
  couponBox: { marginTop: 4, marginBottom: 8 },
  couponInputRow: { flexDirection: 'row', gap: 8 },
  couponInput: {
    flex: 1,
    backgroundColor: SCREEN_BACKGROUND,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.1)',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#000',
  },
  couponDismiss: { borderRadius: BUTTON_RADIUS,
    width: 46,
    height: 46,

    backgroundColor: SCREEN_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
  },
  couponApply: { borderRadius: BUTTON_RADIUS,
    backgroundColor: '#000',

    minWidth: 80,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  couponApplyDisabled: { opacity: 0.5 },
  couponApplyText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  couponError: { fontSize: 12, color: '#FF3B30', marginTop: 6, marginLeft: 4 },
  couponApplied: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  couponCode: { fontSize: 14, fontWeight: '800', color: '#000', letterSpacing: 0.4 },
  couponDiscount: { fontSize: 14, fontWeight: '700', color: '#000' },
  couponRemove: { borderRadius: BUTTON_RADIUS,
    width: 28,
    height: 28,

    backgroundColor: SCREEN_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Material claro (§12): superficie blanca sobre fondo agrupado #F7F7F7,
  // con borde hairline y sombra suave con contexto. Superficie grande =
  // material con presencia sin endurecer.
  pinnedTotals: {
    position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 20,
    shadowColor: '#000', shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 3 }, elevation: 4,
    backgroundColor: '#fff',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5E5EA',
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 24,
  },
  pinnedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5EA',
  },
  pinnedGrandRow: { borderBottomWidth: 0 },
  // Jerarquía por peso sobre material claro (§15): secundario gris,
  // valores en negro con peso medio.
  pinnedLabel: { fontSize: 13, color: '#8E8E93' },
  pinnedValue: { fontSize: 13, fontWeight: '600', color: '#000' },
  pinnedDiscount: { fontSize: 13, fontWeight: '600', color: '#000' },
  pinnedGrandLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#000',
    letterSpacing: -0.2,
  },
  pinnedGrandValue: {
    fontSize: 22,
    fontWeight: '800',
    color: '#000',
    letterSpacing: -0.5,
  },
  // Acción primaria (§16): negro sólido, misma jerarquía que
  // "Continuar". Feedback instantáneo al presionar (§1).
  closeInline: { borderRadius: BUTTON_RADIUS,
    marginTop: 10,
    marginBottom: 6,
    backgroundColor: '#000',

    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeInlineText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  orderDate: { fontSize: 12, lineHeight: 18, color: '#6E6E73', textAlign: 'center', marginTop: 2, marginBottom: 6 },
  pay: { borderRadius: BUTTON_RADIUS,
    backgroundColor: '#000',

    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payText: { color: '#fff', fontWeight: '700', fontSize: 17 },
  // Acción secundaria: superficie neutra, no compite con Continuar.
  cancel: { borderRadius: BUTTON_RADIUS,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',

    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  cancelText: { color: '#000', fontWeight: '600', fontSize: 16 },
});
