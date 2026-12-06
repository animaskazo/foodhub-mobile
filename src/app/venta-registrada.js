import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import SaleReceiptScreen from '../../screens/SaleReceiptScreen';

export default function VentaRegistrada() {
  const { id, pedido, total, method, canal, propina } = useLocalSearchParams();
  return <SaleReceiptScreen order={{ id, order_number: pedido, total: Number(total), tip: Number(propina) || 0 }}
    method={method} channel={canal} onDone={() => router.back()} />;
}
