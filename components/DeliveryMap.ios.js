import React, { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { AppleMaps } from 'expo-maps';
import { geocodeAsync } from 'expo-location';
import { MapPin } from 'lucide-react-native';

// A fixed preview keeps vertical scrolling in the order sheet uninterrupted.
// The address-row button remains available for full map interaction/navigation.
function MapPreview({ address }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let mounted = true;
    geocodeAsync(address).then(locations => {
      const location = locations.find(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude));
      if (mounted) setResult(location ? { coordinates: { latitude: location.latitude, longitude: location.longitude } } : { error: true });
    }).catch(() => { if (mounted) setResult({ error: true }); });
    return () => { mounted = false; };
  }, [address]);

  return <View style={s.map} accessible accessibilityRole="image" accessibilityLabel={`Mapa de entrega: ${address}`}>
    {result?.coordinates ? <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <AppleMaps.View style={StyleSheet.absoluteFill}
        cameraPosition={{ coordinates: result.coordinates, zoom: 15 }}
        markers={[{ id: 'delivery', coordinates: result.coordinates, title: address, systemImage: 'shippingbox.fill', tintColor: '#111111' }]}
        properties={{ isMyLocationEnabled: false, selectionEnabled: false }}
        uiSettings={{ compassEnabled: false, myLocationButtonEnabled: false, scaleBarEnabled: false, togglePitchEnabled: false }} />
    </View> : <View style={s.placeholder}>
      {result?.error ? <MapPin size={24} color="#6E6E73" /> : <ActivityIndicator color="#6E6E73" />}
      <Text style={s.message} accessibilityLiveRegion="polite">{result?.error ? 'No pudimos ubicar esta dirección. Puedes abrirla con el botón de mapa.' : 'Ubicando dirección…'}</Text>
    </View>}
  </View>;
}

export default function DeliveryMap({ address }) {
  const value = String(address || '').trim();
  if (!value || Number.parseInt(String(Platform.Version), 10) < 17) return null;
  return <MapPreview key={value} address={value} />;
}
const s = StyleSheet.create({
  map: { height: 200, borderRadius: 12, overflow: 'hidden', backgroundColor: '#F2F2F2', marginTop: 12, marginBottom: 4 },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  message: { fontSize: 13, lineHeight: 19, color: '#6E6E73', textAlign: 'center' },
});
