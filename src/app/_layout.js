import React from 'react';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OrderExperienceProvider } from '../../components/OrderExperience';
import { SkeletonProvider } from '../../components/Skeleton';
import { SCREEN_BACKGROUND } from '../../lib/surfaces';
import NewOrderBanner from '../../components/NewOrderBanner';
export default function Layout() {
  return <SafeAreaProvider><SkeletonProvider><OrderExperienceProvider><Stack screenOptions={{ headerShown: false, animation: 'none', gestureEnabled: false }}>
    <Stack.Screen name="venta-registrada" options={{ presentation: 'formSheet', sheetAllowedDetents: [0.65, 1], sheetGrabberVisible: true, gestureEnabled: false,
      // iOS 26 desenfoca el borde superior sobre el contenido desplazable: aquí no hay barra que separar.
      scrollEdgeEffects: { top: 'hidden', bottom: 'hidden', left: 'hidden', right: 'hidden' }, animation: 'default', contentStyle: { backgroundColor: SCREEN_BACKGROUND } }} />
    {/* Detalle de un negocio (super-admin): se empuja con la transición de iOS y se vuelve deslizando. */}
    <Stack.Screen name="negocio" options={{ animation: 'default', gestureEnabled: true }} />
    {/* Categorías (admin, desde Productos): misma transición de iOS, se vuelve deslizando. */}
    <Stack.Screen name="categorias" options={{ animation: 'default', gestureEnabled: true }} />
  </Stack><NewOrderBanner /></OrderExperienceProvider></SkeletonProvider></SafeAreaProvider>;
}
