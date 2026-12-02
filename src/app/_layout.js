import React from 'react';
import { Stack } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { OrderExperienceProvider } from '../../components/OrderExperience';
import { SkeletonProvider } from '../../components/Skeleton';
export default function Layout() {
  return <SafeAreaProvider><SkeletonProvider><OrderExperienceProvider><Stack screenOptions={{ headerShown: false, animation: 'none', gestureEnabled: false }}>
    <Stack.Screen name="venta-registrada" options={{ presentation: 'formSheet', sheetAllowedDetents: [0.65, 1], sheetGrabberVisible: true, gestureEnabled: false, animation: 'default', contentStyle: { backgroundColor: 'white' } }} />
  </Stack></OrderExperienceProvider></SkeletonProvider></SafeAreaProvider>;
}
