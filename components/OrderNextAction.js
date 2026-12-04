import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import OrderActionButton from './OrderActionButton';
import { nextOrderAction } from '../lib/orderExperience';
import { useOrderExperience } from './OrderExperience';

export default function OrderNextAction({ order, onSaved, compact = false, secondary = false, contained = false, small = false }) {
  const experience = useOrderExperience();
  const [error, setError] = useState('');
  const action = nextOrderAction(order.status);
  if (!action || !experience || !onSaved) return null;
  const busy = !!experience.pending[order.id];
  const advance = async () => {
    setError('');
    try { await experience.changeStatus(order, action.status, onSaved); }
    catch (err) { setError(err.message || 'No se pudo actualizar el pedido.'); }
  };
  return <View style={contained ? undefined : compact ? s.compact : s.wrap}>
    <OrderActionButton small={small} label={action.label} onPress={advance} busy={busy} secondary={secondary}
      accessibilityLabel={`${action.label}, pedido ${order.order_number || order.id.slice(0, 6)}`} />
    {error ? <Text style={s.error} accessibilityLiveRegion="polite">{error}</Text> : null}
  </View>;
}
const s = StyleSheet.create({
  wrap: { marginBottom: 16 }, compact: { paddingHorizontal: 14, paddingBottom: 14 },
  error: { fontSize: 12, lineHeight: 18, color: '#B42318', marginTop: 6 },
});
