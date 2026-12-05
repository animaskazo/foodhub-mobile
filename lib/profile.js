import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { supabase } from './supabase';
import { getMyStore, peekMyStore } from './store';
import { invalidateCache } from './cache';
import { rememberedLogin } from './rememberedLogin';

// Foto de perfil del usuario conectado (staff.avatar_url). Las pantallas que la
// muestran (header de Pedidos, Perfil) se enteran del cambio sin recargar.
const listeners = new Set();
const current = () => {
  const staff = peekMyStore()?.staff;
  return { name: staff?.full_name || '', url: staff?.avatar_url || null };
};
const emit = () => listeners.forEach(listener => listener(current()));

export function useMyProfile() {
  const [profile, setProfile] = useState(current);
  useEffect(() => {
    listeners.add(setProfile);
    setProfile(current());
    getMyStore().then(() => setProfile(current())).catch(() => {});
    return () => { listeners.delete(setProfile); };
  }, []);
  return profile;
}

async function saveAvatarUrl(url) {
  const { error } = await supabase.rpc('set_my_avatar', { p_url: url });
  if (error) throw new Error(/function|schema cache/i.test(error.message || '')
    ? 'Falta activar las fotos de perfil en el servidor.'
    : 'No se pudo guardar la foto. Inténtalo de nuevo.');
  await invalidateCache('store:me:');
  const fresh = await getMyStore({ forceRefresh: true }).catch(() => null);
  // La pantalla de reingreso con PIN muestra la foto nueva.
  if (fresh) await rememberedLogin.save(fresh).catch(() => {});
  emit();
}

/** Abre la galería (recorte cuadrado), sube la foto y la guarda. Devuelve false si el usuario canceló. */
export async function chooseAvatar() {
  if (Platform.OS !== 'web') {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) throw new Error('Permite el acceso a tus fotos en Ajustes para elegir una.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6 });
  if (result.canceled || !result.assets?.[0]) return false;
  const asset = result.assets[0];
  const body = Platform.OS === 'web'
    ? await (asset.file || await fetch(asset.uri).then(response => response.blob())).arrayBuffer()
    : await new File(asset.uri).arrayBuffer();
  if (body.byteLength > 5 * 1024 * 1024) throw new Error('La foto debe pesar menos de 5 MB.');
  const { user, org } = await getMyStore();
  const path = `avatars/${org.id}/${user.id}/${randomUUID()}.jpg`;
  const { error } = await supabase.storage.from('images').upload(path, body, { contentType: asset.mimeType || 'image/jpeg', upsert: false });
  if (error) throw new Error('No se pudo subir la foto. Revisa la conexión e inténtalo otra vez.');
  await saveAvatarUrl(supabase.storage.from('images').getPublicUrl(path).data.publicUrl);
  return true;
}

export const removeAvatar = () => saveAvatarUrl(null);
