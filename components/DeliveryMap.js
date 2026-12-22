import { useEffect } from 'react';
import * as Linking from 'expo-linking';
// Apple Maps is provided by DeliveryMap.ios.js. Other platforms retain the
// address and external map action without requiring a Google Maps SDK key.
export default function DeliveryMap() {
  return null;
}

// Sin mapa en la app (Android/web): "Ver ubicación" abre Google Maps y se cierra.
export function DeliveryMapScreen({ address, onClose }) {
  useEffect(() => {
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(address || ''))}`).catch(() => {});
    onClose?.();
  }, [address, onClose]);
  return null;
}
