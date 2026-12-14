import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import SuperAdminOnly from '../../components/SuperAdminOnly';
import BusinessDetailScreen from '../../screens/BusinessDetailScreen';

export default function BusinessRoute() {
  const { id } = useLocalSearchParams();
  return <SuperAdminOnly><BusinessDetailScreen id={typeof id === 'string' ? id : null} /></SuperAdminOnly>;
}
