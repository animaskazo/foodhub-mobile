import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import SaleReceiptScreen from '../../screens/SaleReceiptScreen';

export default function VentaRegistrada() {
  const { id, pedido, total, method, canal } = useLocalSearchParams();
  return <SaleReceiptScreen order={{ id, order_number: pedido, total: Number(total) }}
    method={method} channel={canal} onDone={() => router.back()} />;
}
