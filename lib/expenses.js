// Gastos del negocio: lectura, alta/edición, comprobantes y lectura de boletas con IA.
// Mismas tablas y Edge Function que la web (expenses, expense_categories, functions/claude).
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { randomUUID } from 'expo-crypto';
import { supabase } from './supabase';
import { getMyStore, peekMyStore } from './store';
import { cachedFetch, invalidateCache, peekCache } from './cache';
import { expandRecurring, expensePayload, monthWindow } from './expenseData';

const TTL = 2 * 60_000;
const COLUMNS = 'id, amount, expense_date, description, supplier, payment_method, category_id, is_recurring, recurrence_end, branch_id, notes, receipt_url, receipt_type, created_at, expense_categories(id, name, type, color)';

// Categorías por defecto del rubro (las mismas de la web) si el negocio aún no tiene.
const DEFAULT_CATEGORIES = [
  ['Arriendo', 'fijo', '#8b5cf6'], ['Sueldos base', 'fijo', '#3b82f6'], ['Luz', 'fijo', '#f59e0b'], ['Agua', 'fijo', '#06b6d4'],
  ['Gas', 'fijo', '#f97316'], ['Internet / Teléfono', 'fijo', '#6366f1'], ['Contador / Patente', 'fijo', '#64748b'],
  ['Patente municipal', 'fijo', '#475569'], ['Seguro del local', 'fijo', '#0ea5e9'], ['Alarma / Monitoreo', 'fijo', '#7c3aed'],
  ['Software / Suscripciones', 'fijo', '#a855f7'], ['Insumos / Mercadería', 'variable', '#10b981'], ['Carnes y pollo', 'variable', '#dc2626'],
  ['Pescados y mariscos', 'variable', '#0284c7'], ['Frutas y verduras', 'variable', '#16a34a'], ['Lácteos y huevos', 'variable', '#eab308'],
  ['Pan y masas', 'variable', '#d97706'], ['Bebidas y jugos', 'variable', '#0891b2'], ['Cervezas y licores', 'variable', '#b45309'],
  ['Café y té', 'variable', '#78350f'], ['Aceite y abarrotes', 'variable', '#65a30d'], ['Especias y salsas', 'variable', '#c2410c'],
  ['Hielo y carbón', 'variable', '#67e8f9'], ['Packaging / Desechables', 'variable', '#84cc16'], ['Comisiones delivery', 'variable', '#ec4899'],
  ['Flete y combustible', 'variable', '#57534e'], ['Horas extra', 'variable', '#eab308'], ['Mantención equipos', 'variable', '#78716c'],
  ['Control de plagas', 'variable', '#4d7c0f'], ['Uniformes personal', 'variable', '#334155'], ['Lavandería / Manteles', 'variable', '#0d9488'],
  ['Marketing', 'variable', '#ef4444'], ['Limpieza', 'variable', '#14b8a6'], ['Otros', 'variable', '#6b7280'],
];

const keyOf = orgId => `expenses:${orgId}`;

async function loadCategories(organizationId) {
  const { data, error } = await supabase.from('expense_categories').select('id, name, type, color, is_active')
    .eq('organization_id', organizationId).order('type').order('name');
  if (error) throw error;
  if (data?.length) return data.filter(category => category.is_active !== false);
  // Negocio sin categorías: crea las de la web para poder clasificar desde el teléfono.
  try {
    const { data: created, error: insertError } = await supabase.from('expense_categories')
      .insert(DEFAULT_CATEGORIES.map(([name, type, color]) => ({ organization_id: organizationId, name, type, color })))
      .select('id, name, type, color, is_active');
    if (insertError) throw insertError;
    return created || [];
  } catch {
    return [];
  }
}

// Gastos de los últimos 12 meses (con los fijos repetidos en cada mes) y las categorías.
export function getExpenses(options = {}) {
  return getMyStore().then(({ org, branchIds }) => cachedFetch(keyOf(org.id), async () => {
    const window = monthWindow(new Date(), 12);
    let rows = [];
    let rowsError = null;
    try {
      const { data, error } = await supabase.from('expenses').select(COLUMNS)
        .eq('organization_id', org.id)
        .lte('expense_date', window.to)
        .or(`is_recurring.eq.true,expense_date.gte.${window.from}`)
        .order('expense_date', { ascending: false })
        .limit(2000);
      if (error) throw error;
      rows = (data || []).filter(row => !row.branch_id || branchIds.includes(row.branch_id));
    } catch (error) {
      rowsError = error?.message || 'No se pudieron cargar los gastos.';
    }
    let categories = [];
    try {
      categories = await loadCategories(org.id);
    } catch {
      categories = [];
    }
    if (rowsError) throw new Error(rowsError);
    return { rows, categories, expanded: expandRecurring(rows, window.from, window.to) };
  }, { ttl: TTL, persist: true, forceRefresh: options.forceRefresh }));
}

export function peekExpenses() {
  const orgId = peekMyStore()?.org?.id;
  return orgId ? peekCache(keyOf(orgId)) : null;
}

// Tras guardar o eliminar: espera a que se borre también la copia guardada en el
// teléfono (si no, la lista alcanza a leerla como fresca) y avisa a la lista que recargue.
let changed = false;
async function markChanged() {
  changed = true;
  await Promise.all([invalidateCache('expenses:'), invalidateCache('reports:profit')]);
}
export const consumeExpensesChanged = () => { const value = changed; changed = false; return value; };

export async function saveExpense(draft, id = null) {
  const { org, user } = await getMyStore();
  const payload = expensePayload(draft);
  const query = id
    ? supabase.from('expenses').update(payload).eq('id', id).eq('organization_id', org.id)
    : supabase.from('expenses').insert([{ ...payload, organization_id: org.id, recurrence: 'monthly', created_by: user.id }]);
  const { error } = await query;
  if (error) throw new Error(error.message || 'No se pudo guardar el gasto.');
  await markChanged();
}

export async function deleteExpense(id) {
  const { org } = await getMyStore();
  const { error } = await supabase.from('expenses').delete().eq('id', id).eq('organization_id', org.id);
  if (error) throw new Error(error.message || 'No se pudo eliminar el gasto.');
  await markChanged();
}

// Sube la foto de la boleta al mismo lugar que la web (bucket images, carpeta receipts/).
export async function uploadReceipt(asset) {
  const body = Platform.OS === 'web'
    ? await (asset.file || await fetch(asset.uri).then(response => response.blob())).arrayBuffer()
    : await new File(asset.uri).arrayBuffer();
  if (body.byteLength > 10 * 1024 * 1024) throw new Error('La foto debe pesar menos de 10 MB.');
  const path = `receipts/${Date.now()}_${randomUUID().slice(0, 8)}.jpg`;
  const { error } = await supabase.storage.from('images').upload(path, body, { contentType: asset.mimeType || 'image/jpeg', upsert: false });
  if (error) throw new Error('No se pudo subir la foto. Revisa la conexión e inténtalo otra vez.');
  return supabase.storage.from('images').getPublicUrl(path).data.publicUrl;
}

// Lee la boleta o factura con IA (acción extract_receipt de la función claude).
export async function readReceipt(asset) {
  if (!asset?.base64) throw new Error('No se pudo leer la foto.');
  const { data, error } = await supabase.functions.invoke('claude', {
    body: { action: 'extract_receipt', payload: { imageBase64: asset.base64, mimeType: asset.mimeType || 'image/jpeg' } },
  });
  if (error) throw new Error('No se pudo leer la boleta. Completa los datos a mano.');
  if (data?.success === false) throw new Error(data.error || 'No se pudo leer la boleta.');
  return data?.data || data;
}

// Traspaso de la foto recién tomada desde la lista al editor (sin pasarla por la URL).
let stagedReceipt = null;
export const stageReceipt = asset => { stagedReceipt = asset; };
export const takeStagedReceipt = () => { const asset = stagedReceipt; stagedReceipt = null; return asset; };

// Foto de la boleta: cámara o galería. Devuelve null si se cancela.
// base64 va directo a la IA; calidad media para que la lectura sea rápida y legible.
export async function captureReceipt(source = 'camera') {
  const camera = source === 'camera' && Platform.OS !== 'web';
  const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error(camera ? 'Permite el acceso a la cámara en Ajustes para fotografiar boletas.' : 'Permite el acceso a tus fotos en Ajustes para elegir la boleta.');
  }
  const options = { mediaTypes: ['images'], quality: 0.5, base64: true, allowsEditing: false, exif: false };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  return result.assets[0];
}
