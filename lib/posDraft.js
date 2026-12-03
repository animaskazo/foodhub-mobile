import AsyncStorage from '@react-native-async-storage/async-storage';

export const EMPTY_POS_DRAFT = { cart: {}, coupon: null, customer: { name: '', phone: '' }, method: 'cash', table: null };
const entries = new Map();
const listeners = new Map();
const writes = new Map();
const loads = new Map();
export const posDraftKey = store => `fh-pos-draft:v1:${store.user.id}:${store.org.id}`;
const emptySnapshot = { loaded: false, value: EMPTY_POS_DRAFT, error: '', saveError: '' };
export const draftSnapshot = key => key ? entries.get(key) || emptySnapshot : emptySnapshot;
export const subscribeDraft = (key, listener) => {
  if (!key) return () => {};
  if (!listeners.has(key)) listeners.set(key, new Set());
  listeners.get(key).add(listener);
  return () => { listeners.get(key)?.delete(listener); };
};
function publish(key, snapshot) {
  entries.set(key, snapshot);
  listeners.get(key)?.forEach(listener => listener());
}
export function decodePosDraft(raw) {
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!parsed) return EMPTY_POS_DRAFT;
  if (parsed.version !== 1 || !parsed.value || !parsed.value.cart || typeof parsed.value.cart !== 'object' || Array.isArray(parsed.value.cart)) throw new Error('Borrador no válido.');
  const value = parsed.value;
  const cart = {};
  for (const [key, line] of Object.entries(value.cart)) {
    if (!line || typeof line.id !== 'string' || typeof line.name !== 'string' || !Number.isInteger(line.qty) || line.qty < 1 || !Number.isFinite(line.price) || line.price < 0) throw new Error('Borrador no válido.');
    if (line.selection && (!Array.isArray(line.selection.variants) || !Array.isArray(line.selection.extras))) throw new Error('Opciones de producto no válidas.');
    cart[key] = line;
  }
  return { cart, coupon: value.coupon?.id && typeof value.coupon.code === 'string' ? value.coupon : null,
    customer: { name: String(value.customer?.name || ''), phone: String(value.customer?.phone || '') },
    method: ['cash', 'card', 'transfer'].includes(value.method) ? value.method : 'cash',
    table: value.table?.id ? { id: String(value.table.id), name: String(value.table.name || 'Mesa') } : null };
}
export async function loadPosDraft(key, retry = false) {
  if (draftSnapshot(key).loaded && !retry) return;
  if (loads.has(key)) return loads.get(key);
  const task = (async () => {
    try {
      await writes.get(key)?.catch(() => {});
      const raw = await AsyncStorage.getItem(key);
      publish(key, { loaded: true, value: decodePosDraft(raw), error: '', saveError: '' });
    } catch {
      publish(key, { ...draftSnapshot(key), loaded: true, error: 'No se pudo recuperar la venta guardada. Reintenta antes de iniciar otra venta.' });
    }
  })();
  loads.set(key, task);
  try { await task; } finally { loads.delete(key); }
}
export function persistPosDraft(key, value) {
  const task = (writes.get(key) || Promise.resolve()).catch(() => {}).then(async () => {
    if (Object.keys(value.cart).length) await AsyncStorage.setItem(key, JSON.stringify({ version: 1, value }));
    else await AsyncStorage.removeItem(key);
    publish(key, { ...draftSnapshot(key), saveError: '' });
  }).catch(error => {
    publish(key, { ...draftSnapshot(key), saveError: 'No se pudo guardar la venta en este dispositivo.' });
    throw error;
  });
  writes.set(key, task);
  return task;
}
export function updatePosDraft(key, field, next) {
  const previous = draftSnapshot(key);
  if (!previous.loaded || previous.error) return;
  const value = { ...previous.value, [field]: typeof next === 'function' ? next(previous.value[field]) : next };
  publish(key, { ...previous, value });
  persistPosDraft(key, value).catch(() => {});
}
export async function clearPosDraft(key) {
  publish(key, { loaded: true, value: EMPTY_POS_DRAFT, error: '', saveError: '' });
  await persistPosDraft(key, EMPTY_POS_DRAFT);
}
