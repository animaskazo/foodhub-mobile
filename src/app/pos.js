import React, { useEffect } from 'react';
import { router } from 'expo-router';
import PosScreen from '../../screens/PosScreen';
import { peekMyStore } from '../../lib/store';
import { isDriverRole } from '../../lib/roles';

// El repartidor no vende: si llega al POS (enlace o navegación antigua), vuelve al inicio.
export default function PosRoute(props) {
  const driver = isDriverRole(peekMyStore()?.staff);
  useEffect(() => { if (driver) router.replace('/'); }, [driver]);
  return driver ? null : <PosScreen {...props} />;
}
