import React from 'react';
import { View, StyleSheet } from 'react-native';
import { paymentChipPresentation, showsOrderDelay } from '../lib/orderChipPresentation';
import { STATUS_LABELS, ORDER_DOT } from '../lib/store';
import { paymentState } from '../lib/orderExperience';
import StatusChip from './StatusChip';

export function OrderStatusChip({ order, onPress }) {
  const label = STATUS_LABELS[order.status] || order.status || 'Sin estado';
  return <StatusChip label={label} dotColor={ORDER_DOT[order.status] || '#C7C7CC'} onPress={onPress} accessibilityLabel={`Cambiar estado: ${label}`} />;
}
export function PaymentStatusChip({ order }) {
  const presentation = paymentChipPresentation(paymentState(order));
  return <StatusChip label={presentation.label} tone={presentation.tone} iconSource={presentation.check ? require('../assets/figma/payment-check.png') : undefined} />;
}
export default function OrderStatusChips({ order, late = false }) {
  return <View style={s.row}><OrderStatusChip order={order} /><PaymentStatusChip order={order} />
    {showsOrderDelay(order, late) && <StatusChip label="Pedido con demora" tone="danger" />}
  </View>;
}
const s = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 } });
