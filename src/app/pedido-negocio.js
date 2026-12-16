import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import SuperAdminOnly from '../../components/SuperAdminOnly';
import PlatformOrderScreen from '../../screens/PlatformOrderScreen';

export default function PlatformOrderRoute() {
  const { id } = useLocalSearchParams();
  return <SuperAdminOnly><PlatformOrderScreen id={typeof id === 'string' ? id : null} /></SuperAdminOnly>;
}
