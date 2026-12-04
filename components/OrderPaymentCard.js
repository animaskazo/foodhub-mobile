import React from 'react';
import { View, Text, Image, Pressable, Alert, StyleSheet } from 'react-native';
import { paymentState } from '../lib/orderExperience';
import { paymentDetailsText, paymentCardPresentation } from '../lib/orderDetailPresentation';
import OrderInfoCard from './OrderInfoCard';
import OrderActionButton from './OrderActionButton';

export default function OrderPaymentCard({ order, onEditPayment }) {
  const payment = paymentState(order);
  const presentation = paymentCardPresentation(payment, order.status, !!onEditPayment);
  const details = paymentDetailsText(order);
  const showDetails = presentation.showMethod && !!details.description;
  const showReference = presentation.showMethod && !!details.reference;
  return <OrderInfoCard title="Estado del pago" bodyGap={presentation.canRegister ? 5 : 12}>
    <View style={s.row}>
      <Text style={[s.state, s[presentation.tone]]}>{presentation.label}</Text>
      {presentation.canRegister ? <OrderActionButton label="Registrar pago" Icon={null} variant="outline" small onPress={onEditPayment}
        accessibilityLabel="Registrar pago y seleccionar forma de pago" />
        : showDetails && <View style={s.details}>
          <Text style={s.method}>{details.description}</Text>
          {showReference && <Pressable onPress={() => Alert.alert('Información del pago', `${details.description}\nID ${details.reference}`, [{ text: 'Cerrar' }])}
            accessibilityRole="button" accessibilityLabel="Ver información del pago" hitSlop={16} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <Image source={require('../assets/figma/payment-info.png')} style={s.info} resizeMode="contain" />
          </Pressable>}
        </View>}
    </View>
  </OrderInfoCard>;
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 8, rowGap: 12 },
  state: { flexShrink: 1, fontSize: 14, lineHeight: 17, fontWeight: '500', color: '#6E6E73' }, paid: { color: '#1D9F3E' }, pending: { color: '#FF383C' },
  details: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, flexShrink: 1, maxWidth: '100%', marginLeft: 'auto' },
  method: { flexShrink: 1, fontSize: 10, lineHeight: 14, fontWeight: '500', color: '#1A1A1A', textAlign: 'right' },
  info: { width: 12, height: 12 },
});
