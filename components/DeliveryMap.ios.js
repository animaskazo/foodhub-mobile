import React, { useEffect, useRef, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet, Platform, Pressable, Modal, ActionSheetIOS, Alert } from 'react-native';
import * as Linking from 'expo-linking';
import * as Haptics from 'expo-haptics';
import { AppleMaps } from 'expo-maps';
import { geocodeAsync, requestForegroundPermissionsAsync } from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapPin, Maximize2, X, Navigation, LocateFixed } from 'lucide-react-native';

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };

// Rutas a la dirección: Apple Maps siempre; Google Maps y Waze por enlace universal
// (abren la app si está instalada, si no el navegador).
function openDirections({ latitude, longitude }, address) {
  const destination = `${latitude},${longitude}`;
  const apps = [
    { label: 'Apple Maps', url: `http://maps.apple.com/?daddr=${destination}&dirflg=d&q=${encodeURIComponent(address)}` },
    { label: 'Google Maps', url: `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving` },
    { label: 'Waze', url: `https://waze.com/ul?ll=${destination}&navigate=yes` },
  ];
  const open = url => Linking.openURL(url).catch(() => Alert.alert('No se pudo abrir el mapa', 'Inténtalo de nuevo.'));
  ActionSheetIOS.showActionSheetWithOptions(
    { title: 'Cómo llegar', message: address, options: [...apps.map(app => app.label), 'Cancelar'], cancelButtonIndex: apps.length },
    index => { if (index < apps.length) open(apps[index].url); },
  );
}

// Mapa a pantalla completa: se mueve, hace zoom y rota; muestra tu ubicación si lo
// permites, vuelve a centrar en la entrega y abre la ruta en la app de mapas.
function FullMap({ coordinates, address, onClose }) {
  const insets = useSafeAreaInsets();
  const map = useRef(null);
  const [showMe, setShowMe] = useState(false);
  useEffect(() => {
    let alive = true;
    requestForegroundPermissionsAsync().then(result => { if (alive) setShowMe(result.granted); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const recenter = () => {
    Haptics.selectionAsync().catch(() => {});
    map.current?.setCameraPosition({ coordinates, zoom: 16 });
  };
  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose} statusBarTranslucent>
    <View style={s.full}>
      <AppleMaps.View ref={map} style={FILL}
        cameraPosition={{ coordinates, zoom: 16 }}
        markers={[{ id: 'delivery', coordinates, title: address, systemImage: 'shippingbox.fill', tintColor: '#111111' }]}
        properties={{ isMyLocationEnabled: showMe, selectionEnabled: false }}
        uiSettings={{ compassEnabled: true, myLocationButtonEnabled: showMe, scaleBarEnabled: true, togglePitchEnabled: true }} />
      <View style={[s.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cerrar mapa" hitSlop={8}
          style={({ pressed }) => [s.round, pressed && { opacity: 0.7 }]}>
          <X size={20} color="#111" strokeWidth={2.4} />
        </Pressable>
        <Pressable onPress={recenter} accessibilityRole="button" accessibilityLabel="Centrar en la dirección de entrega" hitSlop={8}
          style={({ pressed }) => [s.round, pressed && { opacity: 0.7 }]}>
          <LocateFixed size={20} color="#111" strokeWidth={2.2} />
        </Pressable>
      </View>
      <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
        <View style={s.addressRow}>
          <MapPin size={18} color="#6E6E73" />
          <Text style={s.address} numberOfLines={2}>{address}</Text>
        </View>
        <Pressable onPress={() => openDirections(coordinates, address)} accessibilityRole="button"
          accessibilityLabel={`Cómo llegar a ${address}`} style={({ pressed }) => [s.go, pressed && { opacity: 0.8 }]}>
          <Navigation size={18} color="#fff" />
          <Text style={s.goText}>Cómo llegar</Text>
        </Pressable>
      </View>
    </View>
  </Modal>;
}

// Vista previa fija dentro del pedido (no roba el scroll). Al tocarla se abre el
// mapa completo, que sí se puede mover.
function MapPreview({ address, height, flush }) {
  const [result, setResult] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let mounted = true;
    geocodeAsync(address).then(locations => {
      const location = locations.find(point => Number.isFinite(point.latitude) && Number.isFinite(point.longitude));
      if (mounted) setResult(location ? { coordinates: { latitude: location.latitude, longitude: location.longitude } } : { error: true });
    }).catch(() => { if (mounted) setResult({ error: true }); });
    return () => { mounted = false; };
  }, [address]);

  const coordinates = result?.coordinates;
  return <>
    <Pressable onPress={() => coordinates && setOpen(true)} disabled={!coordinates} style={[s.map, height && { height }, flush && s.flush]}
      accessibilityRole={coordinates ? 'button' : 'image'}
      accessibilityLabel={coordinates ? `Mapa de entrega: ${address}. Toca para ampliarlo` : `Mapa de entrega: ${address}`}>
      {coordinates ? <>
        <View style={FILL} pointerEvents="none">
          <AppleMaps.View style={FILL}
            cameraPosition={{ coordinates, zoom: 15 }}
            markers={[{ id: 'delivery', coordinates, title: address, systemImage: 'shippingbox.fill', tintColor: '#111111' }]}
            properties={{ isMyLocationEnabled: false, selectionEnabled: false }}
            uiSettings={{ compassEnabled: false, myLocationButtonEnabled: false, scaleBarEnabled: false, togglePitchEnabled: false }} />
        </View>
        <View style={s.expand} pointerEvents="none"><Maximize2 size={14} color="#fff" /><Text style={s.expandText}>Ampliar</Text></View>
      </> : <View style={s.placeholder}>
        {result?.error ? <MapPin size={24} color="#6E6E73" /> : <ActivityIndicator color="#6E6E73" />}
        <Text style={s.message} accessibilityLiveRegion="polite">{result?.error ? 'No pudimos ubicar esta dirección. Puedes abrirla con el botón de mapa.' : 'Ubicando dirección…'}</Text>
      </View>}
    </Pressable>
    {open && coordinates && <FullMap coordinates={coordinates} address={address} onClose={() => setOpen(false)} />}
  </>;
}

export default function DeliveryMap({ address, height, flush = false }) {
  const value = String(address || '').trim();
  if (!value || Number.parseInt(String(Platform.Version), 10) < 17) return null;
  return <MapPreview key={value} address={value} height={height} flush={flush} />;
}

const s = StyleSheet.create({
  map: { height: 200, borderRadius: 12, overflow: 'hidden', backgroundColor: '#F2F2F2', marginTop: 12, marginBottom: 4 },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  message: { fontSize: 13, lineHeight: 19, color: '#6E6E73', textAlign: 'center' },
  flush: { marginTop: 0, marginBottom: 16 },
  expand: { position: 'absolute', right: 10, bottom: 10, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.6)' },
  expandText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  full: { flex: 1, backgroundColor: '#F2F2F2' },
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingHorizontal: 16, paddingTop: 16, gap: 12, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: -4 } },
  addressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  address: { flex: 1, fontSize: 16, lineHeight: 21, fontWeight: '600', color: '#111' },
  go: { minHeight: 52, borderRadius: 16, backgroundColor: '#000', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  goText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
});
