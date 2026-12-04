import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { isActiveOrder, orderWait, nextOrderAction } from '../lib/orderExperience';
import { orderTimingText } from '../lib/orderDetailPresentation';
import { useOrderExperience } from './OrderExperience';
import { OrderStatusChip } from './OrderStatusChips';
import OrderInfoCard from './OrderInfoCard';
import OrderActions from './OrderActions';

export default function OrderStateCard({ order, prepMinutes = 0, onEditStatus, onOrderUpdated }) {
  const experience = useOrderExperience();
  const active = isActiveOrder(order);
  const wait = orderWait(order, prepMinutes, experience?.now);
  const scheduled = wait?.label === 'Programado' && order.scheduled_at;
  const timing = scheduled ? `Programado: ${new Date(order.scheduled_at).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : orderTimingText(order, experience?.now);
  const showTiming = active && !!timing;
  const showActions = !['ready', 'delivered'].includes(order.status) && (!!onEditStatus || (!!onOrderUpdated && !!nextOrderAction(order.status)));
  return <OrderInfoCard title="Estado del pedido" bodyGap={8} action={<OrderStatusChip order={order} />}>
    {showTiming || showActions ? <>
      {showTiming && <Text style={[s.timing, wait?.late && s.late]}>{timing}</Text>}
      {showActions && <View style={s.actions}>
        <OrderActions order={order} onEditStatus={onEditStatus} onOrderUpdated={onOrderUpdated} />
      </View>}
    </> : null}
  </OrderInfoCard>;
}
const s = StyleSheet.create({
  timing: { fontSize: 14, lineHeight: 17, fontWeight: '500', color: '#7F7F7F' }, late: { color: '#FF383C' },
  actions: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#F2F2F7' },
});
