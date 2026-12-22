// Ruta del repartidor: lógica pura para el mapa (encuadre y resumen).

// Cámara que muestra toda la ruta: centro del recuadro y un zoom con margen
// (los botones y la hoja de abajo tapan parte del mapa).
export function routeCamera(points, padding = 1.8) {
  const valid = (points || []).filter(p => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude));
  if (!valid.length) return null;
  const lats = valid.map(p => p.latitude);
  const lngs = valid.map(p => p.longitude);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  const center = { latitude: (minLat + maxLat) / 2, longitude: (minLng + maxLng) / 2 };
  const lngSpan = (maxLng - minLng) * Math.cos((center.latitude * Math.PI) / 180);
  const span = Math.max(maxLat - minLat, lngSpan, 0.002) * padding;
  const zoom = Math.min(17, Math.max(3, Math.log2(360 / span)));
  return { coordinates: center, zoom: Math.round(zoom * 10) / 10 };
}

// "12 min · 4,3 km"
export function routeSummary(meters, seconds) {
  const parts = [];
  if (Number.isFinite(seconds) && seconds >= 0) {
    const minutes = Math.max(1, Math.round(seconds / 60));
    parts.push(minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);
  }
  if (Number.isFinite(meters) && meters >= 0) {
    parts.push(meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1).replace('.', ',')} km`);
  }
  return parts.join(' · ');
}
