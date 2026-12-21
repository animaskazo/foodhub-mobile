import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { supabase } from './supabase';
import { deliveryPhotoPath } from './delivery';

// "Modo repartidor" se guarda en este teléfono: el repartidor entra con una cuenta
// de vendedor y lo activa en su perfil. No cambia nada en la base.
const KEY = 'foodhub:driver-mode';
let current = false;
let loaded = false;
const listeners = new Set();

const emit = () => listeners.forEach(listener => listener(current));

async function load() {
  if (loaded) return current;
  try { current = (await AsyncStorage.getItem(KEY)) === '1'; } catch { current = false; }
  loaded = true;
  emit();
  return current;
}

export const peekDriverMode = () => current;

export async function setDriverMode(on) {
  current = !!on;
  loaded = true;
  emit();
  try { await (current ? AsyncStorage.setItem(KEY, '1') : AsyncStorage.removeItem(KEY)); } catch { /* best-effort */ }
}

export function useDriverMode() {
  const [on, setOn] = useState(current);
  useEffect(() => {
    listeners.add(setOn);
    load().then(setOn);
    return () => { listeners.delete(setOn); };
  }, []);
  return on;
}

// Foto de la entrega con la cámara (en web, desde archivos).
export async function captureDeliveryPhoto() {
  const camera = Platform.OS !== 'web';
  const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('Permite el acceso a la cámara en Ajustes para fotografiar la entrega.');
  const options = { mediaTypes: ['images'], quality: 0.5, allowsEditing: false, exif: false };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  return result.assets[0];
}

export async function uploadDeliveryPhoto(orderId, asset) {
  const body = Platform.OS === 'web'
    ? await (asset.file || await fetch(asset.uri).then(response => response.blob())).arrayBuffer()
    : await new File(asset.uri).arrayBuffer();
  if (body.byteLength > 10 * 1024 * 1024) throw new Error('La foto debe pesar menos de 10 MB.');
  const { error } = await supabase.storage.from('images')
    .upload(deliveryPhotoPath(orderId), body, { contentType: asset.mimeType || 'image/jpeg', upsert: true });
  if (error) throw new Error('No se pudo subir la foto. Revisa la conexión e inténtalo otra vez.');
}

export const deliveryPhotoUrl = orderId => supabase.storage.from('images').getPublicUrl(deliveryPhotoPath(orderId)).data.publicUrl;
