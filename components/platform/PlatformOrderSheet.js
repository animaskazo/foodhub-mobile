import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { Bone } from '../Skeleton';
import OrderDetailSheet from '../OrderDetailSheet';
import { getPlatformOrder } from '../../lib/superAdmin';

// Abre el detalle de un pedido de cualquier negocio en la misma hoja de Pedidos, en solo
// lectura. Se muestra al tiro con lo que trae la tarjeta y se completa con los productos.
export function usePlatformOrderSheet() {
  const [order, setOrder] = useState(null);
  const [business, setBusiness] = useState('');
  const open = (row, businessName = '') => {
    setOrder(row);
    setBusiness(businessName);
    getPlatformOrder(row.id, { forceRefresh: true })
      .then(full => setOrder(current => (current?.id === full.id ? { ...current, ...full } : current)),
        error => Alert.alert('No se pudo cargar el detalle', error?.message || 'Inténtalo de nuevo.'));
  };
  const sheet = <OrderDetailSheet order={order} subtitlePrefix={business} onClose={() => setOrder(null)} />;
  return { open, sheet };
}

// Mientras cargan: el mismo tamaño y forma que DashboardOrderCard.
export function OrderCardBone() {
  return <View style={{ borderRadius: 16, backgroundColor: '#fff', marginBottom: 16, padding: 16, gap: 12 }} accessibilityState={{ busy: true }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Bone width={90} height={26} /><Bone width={70} height={22} /></View>
    <View style={{ flexDirection: 'row', gap: 8 }}><Bone width={86} height={28} radius={14} /><Bone width={86} height={28} radius={14} /></View>
    <Bone width="45%" height={17} />
    <Bone width="30%" height={12} />
  </View>;
}
