import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { ImageOff } from 'lucide-react-native';
import { Bone } from './Skeleton';

// Fotos con expo-image: caché en memoria y disco, decodificación fuera del hilo
// principal. Al volver a una categoría o reabrir un producto, la foto aparece al
// instante (sin parpadeo ni nueva descarga). El esqueleto queda debajo y la foto
// lo cubre al cargar; si viene de la red entra con un fundido corto.
const FIT = { cover: 'cover', contain: 'contain', stretch: 'fill', center: 'none' };

function LoadingImage({ source, style, onLoad, onError, resizeMode, contentFit, ...props }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  return <View style={[style, { overflow: 'hidden' }]} accessibilityState={{ busy: !ready }}>
    {!ready && <Bone radius={0} style={StyleSheet.absoluteFill} />}
    {failed ? <View style={s.fallback}><ImageOff size={20} color="#8E8E93" /></View> : <Image {...props} source={source}
      style={StyleSheet.absoluteFill}
      contentFit={contentFit || FIT[resizeMode] || 'cover'}
      cachePolicy="memory-disk"
      transition={150}
      onLoad={event => { setReady(true); onLoad?.(event); }}
      onError={event => { setReady(true); setFailed(true); onError?.(event); }} />}
  </View>;
}

// La key reinicia el estado cuando una fila reciclada recibe otra foto.
export default function SkeletonImage(props) {
  return <LoadingImage key={props.source?.uri || String(props.source)} {...props} />;
}

// Descarga a disco las fotos del catálogo para que cambiar de categoría no espere a la red.
export function prefetchImages(urls) {
  const list = [...new Set((urls || []).filter(url => typeof url === 'string' && /^https?:/.test(url)))];
  if (list.length) Image.prefetch(list, 'disk').catch(() => {});
}

const s = StyleSheet.create({ fallback: { ...StyleSheet.absoluteFill, backgroundColor: '#E3E3E8', alignItems: 'center', justifyContent: 'center' } });
