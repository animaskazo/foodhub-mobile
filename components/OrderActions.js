import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useOrderExperience } from './OrderExperience';
import OrderActionButton from './OrderActionButton';
import OrderNextAction from './OrderNextAction';

export default function OrderActions({ order, onEditStatus, onOrderUpdated }) {
  const experience = useOrderExperience();
  const busy = !!experience?.pending[order.id];
  if (['ready', 'delivered'].includes(order.status)) return null;
  return <View style={s.row}>
    {onEditStatus && <OrderActionButton label="Editar estado" Icon={null} variant="muted" small disabled={busy}
      accessibilityLabel={`Editar estado del pedido ${order.order_number || order.id.slice(0, 6)}`} onPress={onEditStatus} />}
    <OrderNextAction order={order} onSaved={onOrderUpdated} contained small />
  </View>;
}
const s = StyleSheet.create({ row: { minHeight: 28, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 8 } });
