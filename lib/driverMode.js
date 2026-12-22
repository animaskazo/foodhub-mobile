import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { supabase } from './supabase';
import { deliveryPhotoPath, amountToCollect } from './delivery';
import { getMyStore, invalidateOrdersCache, peekMyStore } from './store';
import { isDriverRole } from './roles';

// Repartidor propio (rol driver): tomar un pedido y entregarlo con foto.

export const peekDriverId = () => {
  const store = peekMyStore();
  return isDriverRole(store?.staff) ? store?.staff?.id || store?.user?.id || null : null;
};

async function myDriver() {
  const store = await getMyStore();
  const id = store?.staff?.id || store?.user?.id;
  if (!isDriverRole(store?.staff) || !id) throw new Error('Solo un repartidor puede hacer esto.');
  return { id, branchIds: store.branchIds || [] };
}

// Tomar un pedido libre. Solo si nadie lo tomó antes (driver_id is null): si dos
// repartidores lo tocan a la vez, el segundo recibe el aviso.
export async function takeOrder(order) {
  const { id, branchIds } = await myDriver();
  const { data, error } = await supabase.from('orders')
    .update({ driver_id: id, picked_up_at: new Date().toISOString() })
    .eq('id', order.id).is('driver_id', null).in('branch_id', branchIds)
    .select('id, status, driver_id, picked_up_at').maybeSingle();
  if (error) throw new Error('No se pudo tomar el pedido. Revisa la conexión e inténtalo otra vez.');
  if (!data) throw new Error('Otro repartidor ya tomó este pedido.');
  await invalidateOrdersCache();
  return data;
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

async function uploadDeliveryPhoto(orderId, asset) {
  const body = Platform.OS === 'web'
    ? await (asset.file || await fetch(asset.uri).then(response => response.blob())).arrayBuffer()
    : await new File(asset.uri).arrayBuffer();
  if (body.byteLength > 10 * 1024 * 1024) throw new Error('La foto debe pesar menos de 10 MB.');
  const path = deliveryPhotoPath(orderId);
  const { error } = await supabase.storage.from('images')
    .upload(path, body, { contentType: asset.mimeType || 'image/jpeg', upsert: true });
  if (error) throw new Error('No se pudo subir la foto. Revisa la conexión e inténtalo otra vez.');
  return `${supabase.storage.from('images').getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
}

// Entregar: sube la foto y deja el pedido entregado, solo si lo lleva este repartidor.
// Antes de la foto y de guardar: el pedido debe estar pagado completo. Se consulta
// la base (no la lista en pantalla), por si el pago se registró en otro equipo.
export async function pendingPayment(order) {
  let fresh;
  try {
    const { data, error } = await supabase.from('orders').select('total, payments(status, amount)').eq('id', order.id).maybeSingle();
    if (error) throw error;
    fresh = data;
  } catch {
    throw new Error('No se pudo revisar el pago. Revisa tu conexión e inténtalo de nuevo.');
  }
  return amountToCollect(fresh || order);
}

export async function deliverOrder(order, photo) {
  const { id, branchIds } = await myDriver();
  if (await pendingPayment(order) > 0) throw new Error('Registra el pago antes de marcar el pedido como entregado.');
  const url = await uploadDeliveryPhoto(order.id, photo);
  const { data, error } = await supabase.from('orders')
    .update({ status: 'delivered', delivered_at: new Date().toISOString(), delivery_photo_url: url })
    .eq('id', order.id).eq('driver_id', id).in('branch_id', branchIds)
    .not('status', 'in', '(delivered,cancelled,refunded)')
    .select('id, status, delivered_at, delivery_photo_url, driver_id').maybeSingle();
  if (error) throw new Error('No se pudo marcar como entregado. Inténtalo de nuevo.');
  if (!data) throw new Error('El pedido cambió (quizás lo cancelaron). Actualiza la lista.');
  await invalidateOrdersCache();
  return data;
}

// Resumen del día: lo que entregó hoy y los repartos listos del local.
// Cada consulta con su propio try/catch: si una falla, la otra igual se muestra.
let lastDay = null;
export const peekDriverDay = () => lastDay;

export async function getDriverDay() {
  const { id, branchIds } = await myDriver();
  const start = new Date(); start.setHours(0, 0, 0, 0);
  let delivered = lastDay?.delivered || [];
  let ready = lastDay?.ready || [];
  let week = lastDay?.week || [];
  let error = '';
  try {
    const { data, error: e } = await supabase.from('orders')
      .select('id, order_number, status, total, customer_name, delivery_address, picked_up_at, delivered_at, delivery_photo_url, payments(status, amount)')
      .eq('driver_id', id).eq('status', 'delivered').gte('delivered_at', start.toISOString())
      .in('branch_id', branchIds).order('delivered_at', { ascending: false });
    if (e) throw e;
    delivered = data || [];
  } catch { error = 'No se pudieron cargar tus entregas de hoy.'; }
  try {
    const { data, error: e } = await supabase.from('orders')
      .select('id, status, delivery_type, delivery_provider, uber_delivery_id, driver_id')
      .eq('status', 'ready').eq('delivery_type', 'delivery').in('branch_id', branchIds);
    if (e) throw e;
    ready = data || [];
  } catch { error = error || 'No se pudieron cargar los pedidos listos.'; }
  // Entregas de los últimos 7 días (solo la hora), para el gráfico de la semana.
  try {
    const since = new Date(start); since.setDate(since.getDate() - 6);
    const { data, error: e } = await supabase.from('orders')
      .select('delivered_at')
      .eq('driver_id', id).eq('status', 'delivered').gte('delivered_at', since.toISOString())
      .in('branch_id', branchIds).limit(1000);
    if (e) throw e;
    week = (data || []).map(row => row.delivered_at);
  } catch { /* sin gráfico de la semana; el resto del resumen igual se muestra */ }
  lastDay = { delivered, ready, week, driverId: id };
  return { ...lastDay, error };
}
