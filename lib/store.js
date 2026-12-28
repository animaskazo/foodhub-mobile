import { ACTIVE_ORDER_STATUSES, HISTORY_ORDER_STATUSES } from './orderExperience';
import { resetExperience } from './experienceEvents';
import { orderStatusPatch, isRevenueOrderStatus } from './orderStatus';
import { supabase } from '../lib/supabase';
import {
  cachedFetch,
  peekCache,
  invalidateCache,
  clearAllCache,
} from './cache';

export const ORDER_DETAILS = 'id, order_number, status, total, subtotal, tax_amount, discount_amount, delivery_fee, order_type, delivery_type, delivery_provider, delivered_at, driver_id, picked_up_at, delivery_photo_url, driver:staff!orders_driver_id_fkey(full_name), customer_name, customer_phone, delivery_address, delivery_notes, notes, scheduled_at, ready_at, created_at, order_items(product_name, quantity, unit_price, total_price, discount_amount, discount_source, order_item_variants(variant_option_name), order_item_ingredients(ingredient_name)), payments(method, status, amount, tip_amount, reference_code, klap_order_id:payment_details->>klap_order_id)';

const STORE_TTL = 10 * 60 * 1000; // el local casi no cambia
const ORDERS_TTL = 45 * 1000; // balance entre frescura y tabs instantáneos

const storeKey = () => 'store:me:v8';
const ordersKey = (branchIds, limit) =>
  `orders:details-v3:${[...branchIds].sort().join(',')}:${limit}`;

// Datos del local del usuario logueado (misma lógica que el POS web).
// Cacheado: la 2ª lectura es instantánea (memoria) y persiste entre reinicios.
export async function getMyStore(options = {}) {
  return cachedFetch(
    storeKey(),
    async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('Sin sesión.');

      const { data: staff, error: staffError } = await supabase
        .from('staff')
        .select('organization_id, role, full_name, avatar_url, is_active')
        .eq('id', user.id)
        .single();
      if (staffError || !staff) throw new Error('Usuario sin local asignado.');

      const { data: org, error: orgError } = await supabase
        .from('organizations')
        .select('id, name, logo_url, cover_url, phone, email, address, description, default_tax_rate, prep_time, settings')
        .eq('id', staff.organization_id)
        .single();
      if (orgError || !org) throw new Error('Local no encontrado.');

      const { data: branches } = await supabase
        .from('branches')
        .select('id')
        .eq('organization_id', org.id);
      const branchIds = (branches || []).map((b) => b.id);

      return { user, staff, org, branchIds };
    },
    { ttl: STORE_TTL, forceRefresh: options.forceRefresh }
  );
}

/** Lectura síncrona para pintar el tab al instante sin spinner. */
export function peekMyStore() {
  return peekCache(storeKey());
}

export async function updateStorePrepTime(minutes) {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 240) {
    throw new Error('Ingresa un tiempo entre 0 y 240 minutos.');
  }
  const { org } = await getMyStore();
  const { data, error } = await supabase.from('organizations')
    .update({ prep_time: minutes }).eq('id', org.id)
    .select('prep_time').single();
  if (error || data?.prep_time !== minutes) throw new Error('No se pudo guardar el tiempo. Inténtalo de nuevo.');
  await invalidateCache(storeKey());
  return data.prep_time;
}

// Correos de las ventas cobradas en la app, por canal (organizations.settings.emails).
export const SALE_CHANNELS = Object.freeze([
  { id: 'delivery', label: 'Delivery', detail: 'El cliente no está en el local' },
  { id: 'pickup', label: 'Retiro', detail: 'Pasa a buscar su pedido' },
  { id: 'local', label: 'En local', detail: 'Mesa o mostrador' },
]);
export const EMAIL_KINDS = Object.freeze([
  { key: 'sale_notification_channels', title: 'Aviso de cada venta' },
  { key: 'customer_receipt_channels', title: 'Confirmación de pedido' },
  { key: 'order_ready_channels', title: 'Pedido listo' },
  { key: 'order_on_the_way_channels', title: 'Pedido en camino' },
]);
export const EMAIL_DEFAULTS = Object.freeze({
  sale_notification_channels: ['delivery', 'pickup', 'local'],
  sale_notification_to: null,
  customer_receipt_channels: ['delivery', 'pickup'],
  order_ready_channels: ['delivery', 'pickup'],
  order_on_the_way_channels: ['delivery'],
});
export const emailSettingsOf = org => ({ ...EMAIL_DEFAULTS, ...(org?.settings?.emails || {}) });
/** Canal de una venta del POS: 'delivery', 'pickup' o 'local'. */
export const saleChannel = dispatch => (dispatch === 'delivery' || dispatch === 'local' ? dispatch : 'pickup');
/** "Todos", "Apagado", "Solo delivery" o "Delivery y retiro". */
export function channelsSummary(channels = []) {
  if (channels.length === SALE_CHANNELS.length) return 'Todos';
  if (!channels.length) return 'Apagado';
  const labels = SALE_CHANNELS.filter(c => channels.includes(c.id)).map(c => c.label.toLowerCase());
  const text = labels.length === 1 ? `Solo ${labels[0]}` : `${labels.slice(0, -1).join(', ')} y ${labels.at(-1)}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
// El cliente deja su correo solo si algún correo para él está activo en el canal de la venta.
export const asksCustomerEmail = (org, channel) => {
  const prefs = emailSettingsOf(org);
  return prefs.customer_receipt_channels.includes(channel) || prefs.order_ready_channels.includes(channel);
};
export const canManageSettings = staff => ['owner', 'manager', 'admin'].includes(staff?.role);

/** Guarda solo las claves cambiadas; el servidor conserva el resto. */
export async function saveEmailSettings(patch) {
  const { data, error } = await supabase.rpc('set_email_settings', { prefs: patch });
  if (error) throw new Error(/correo inválido/i.test(error.message || '') ? 'Revisa el formato del correo.'
    : /permiso/i.test(error.message || '') ? 'Solo el dueño o un administrador puede cambiar esto.'
    : 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.');
  await invalidateCache(storeKey());
  await getMyStore({ forceRefresh: true }).catch(() => {});
  return { ...EMAIL_DEFAULTS, ...(data || {}) };
}

/** Últimas órdenes del local con sus ítems (mismo detalle que la web).
 * Cacheadas con SWR: si hay datos, se devuelven al instante y se
 * revalidan en background para que el cambio de tab se sienta suave. */
export async function getRecentOrders(branchIds, limit = 60, options = {}) {
  if (!branchIds.length) return [];
  return cachedFetch(
    ordersKey(branchIds, limit),
    async () => {
      const { data, error } = await supabase
        .from('orders')
        .select(
          ORDER_DETAILS
        )
        .in('branch_id', branchIds)
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data || [];
    },
    { ttl: ORDERS_TTL, forceRefresh: options.forceRefresh }
  );
}

// Active orders are fetched independently so old open orders are never hidden
// by the history page limit. History keeps monthly groups and loads in pages.
export async function getActiveOrders(branchIds, options = {}) {
  if (!branchIds.length) return [];
  const key = `orders:active:v3:${[...branchIds].sort().join(',')}`;
  return cachedFetch(key, async () => {
    const orders = [];
    for (let offset = 0; ; offset += 250) {
      const { data, error } = await supabase.from('orders').select(ORDER_DETAILS)
        .in('branch_id', branchIds).in('status', ACTIVE_ORDER_STATUSES)
        .order('created_at', { ascending: true }).order('id', { ascending: true }).range(offset, offset + 249);
      if (error) throw error;
      orders.push(...data);
      if (data.length < 250) break;
    }
    return orders;
  }, { ttl: ORDERS_TTL, forceRefresh: options.forceRefresh, persist: false });
}
// Repartidor: todos los delivery listos, sin importar la antigüedad, y lo que él
// entregó en los últimos 7 días. "Listo" es historial para el resto, que se carga
// por páginas por fecha de creación y dejaría fuera los pedidos antiguos.
export async function getDriverOrders(branchIds, driverId, options = {}) {
  if (!branchIds.length || !driverId) return [];
  const key = `orders:driver:v1:${driverId}:${[...branchIds].sort().join(',')}`;
  return cachedFetch(key, async () => {
    const orders = [];
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: delivered, error: deliveredError } = await supabase.from('orders').select(ORDER_DETAILS)
      .in('branch_id', branchIds).eq('driver_id', driverId).eq('status', 'delivered').gte('delivered_at', since)
      .order('delivered_at', { ascending: false }).limit(200);
    if (deliveredError) throw deliveredError;
    orders.push(...(delivered || []));
    for (let offset = 0; ; offset += 250) {
      const { data, error } = await supabase.from('orders').select(ORDER_DETAILS)
        .in('branch_id', branchIds).eq('status', 'ready').eq('delivery_type', 'delivery')
        .order('created_at', { ascending: true }).order('id', { ascending: true }).range(offset, offset + 249);
      if (error) throw error;
      orders.push(...data);
      if (data.length < 250) break;
    }
    return orders;
  }, { ttl: ORDERS_TTL, forceRefresh: options.forceRefresh, persist: false });
}
export async function getOrderHistory(branchIds, cursor = null, options = {}) {
  if (!branchIds.length) return [];
  const key = `orders:history:v3:${[...branchIds].sort().join(',')}:${cursor?.id || 'first'}`;
  return cachedFetch(key, async () => {
    let query = supabase.from('orders').select(ORDER_DETAILS)
      .in('branch_id', branchIds).in('status', HISTORY_ORDER_STATUSES)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(150);
    if (cursor) query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }, { ttl: ORDERS_TTL, forceRefresh: options.forceRefresh, persist: false });
}

/** Lectura síncrona para estado inicial de los tabs. */
export function peekRecentOrders(branchIds, limit = 60) {
  if (!branchIds?.length) return null;
  return peekCache(ordersKey(branchIds, limit));
}

/** Llamar tras crear/anular un pedido para que los tabs se refresquen. */
export function invalidateOrdersCache() {
  return invalidateCache('orders:');
}

export async function updateOrderStatus(order, status) {
  const patch = orderStatusPatch(status);
  const { branchIds } = await getMyStore();
  if (!branchIds.length) throw new Error('No tienes acceso a este pedido.');
  const { data: current, error: readError } = await supabase.from('orders')
    .select('id, uber_delivery_id').eq('id', order.id).in('branch_id', branchIds).single();
  if (readError || !current) throw new Error('No se pudo acceder al pedido. Inténtalo de nuevo.');
  if (current.uber_delivery_id && ['preparing', 'ready'].includes(status)) patch.uber_status = status;
  const { data, error } = await supabase.from('orders').update(patch)
    .eq('id', order.id).eq('status', order.status).in('branch_id', branchIds)
    .select('id, status, ready_at, delivered_at, uber_delivery_id').single();
  if (error || !data) throw new Error('No se pudo guardar. El pedido pudo cambiar; actualiza la lista e inténtalo de nuevo.');
  await invalidateOrdersCache();
  return data;
}

/** Llamar al cerrar sesión para no mezclar locales. */
export function clearStoreCache() {
  resetExperience();
  clearAllCache();
}

export const fmtMoney = (n) =>
  `$${Math.round(Number(n) || 0).toLocaleString('es-CL')}`;

export const isToday = (iso) => {
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
};

// Estados que cuentan como venta (no canceladas).
export const isCounted = isRevenueOrderStatus;

export function summarizeToday(orders) {
  const today = orders.filter((o) => isToday(o.created_at) && isCounted(o.status));
  const revenue = today.reduce((acc, o) => acc + Number(o.total || 0), 0);
  const count = today.length;
  return {
    revenue,
    count,
    ticket: count > 0 ? Math.round(revenue / count) : 0,
  };
}

export function summarizeYesterday(orders) {
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const sameDay = (iso) => {
    const d = new Date(iso);
    return (
      d.getFullYear() === y.getFullYear() &&
      d.getMonth() === y.getMonth() &&
      d.getDate() === y.getDate()
    );
  };
  const list = orders.filter((o) => sameDay(o.created_at) && isCounted(o.status));
  return list.reduce((acc, o) => acc + Number(o.total || 0), 0);
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Buenos días';
  if (h < 20) return 'Buenas tardes';
  return 'Buenas noches';
}

export const STATUS_LABELS = {
  scheduled: 'Programado',
  refunded: 'Reembolsado',
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  preparing: 'En cocina',
  ready: 'Listo',
  delivered: 'Listo',
  paid: 'Pagado',
  cancelled: 'Anulado',
};

// Lenguaje de estado único: mismo punto en lista y detalle (§16).
export const ORDER_DOT = {
  scheduled: '#AF52DE',
  refunded: '#8E8E93',
  cancelled: '#FF3B30',
  ready: '#34C759',
  delivered: '#34C759',
  paid: '#34C759',
  preparing: '#FF9F0A',
  pending: '#C7C7CC',
  confirmed: '#007AFF',
};

export const ORDER_TYPE_LABELS = {
  pickup: 'Retiro',
  delivery: 'Delivery',
};

// Un pedido con su detalle (productos y pagos), para el aviso de pedido nuevo.
export async function getOrderById(id) {
  // Igual que ORDER_DETAILS, más la foto de cada producto (miniaturas del aviso).
  const select = ORDER_DETAILS.replace('order_items(product_name,', 'order_items(product_name, products(product_images(url, is_primary, sort_order)),');
  const { data, error } = await supabase.from('orders').select(select).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

// Fetch totals and payments for the period; item details only for the eight visible orders.
export async function getDashboardPeriod(branchIds, bounds, options = {}) {
  if (!branchIds.length) return { orders: [], recent: [] };
  const key = `orders:period:v3:${[...branchIds].sort().join(',')}:${bounds.previousStart}:${bounds.start}:${bounds.end}`;
  return cachedFetch(key, async () => {
    const orders = [];
    const size = 500;
    for (let offset = 0; ; offset += size) {
      const { data, error } = await supabase.from('orders')
        .select('id, created_at, total, status, order_type, delivery_type, payments(method, status, amount)')
        .in('branch_id', branchIds)
        .gte('created_at', bounds.previousStart).lt('created_at', bounds.end)
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(offset, offset + size - 1);
      if (error) throw error;
      orders.push(...data);
      if (data.length < size) break;
    }
    const { data: recent, error } = await supabase.from('orders').select(ORDER_DETAILS)
      .in('branch_id', branchIds).gte('created_at', bounds.start).lt('created_at', bounds.end)
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(8);
    if (error) throw error;
    return { orders, recent };
  }, { ttl: ORDERS_TTL, persist: false, forceRefresh: options.forceRefresh });
}

// Visits are daily totals for the organization, rather than individual events.
export async function getStoreVisits(organizationId, range, options = {}) {
  const key = `visits:period:${organizationId}:${range.start}:${range.end}`;
  return cachedFetch(key, async () => {
    let visits = 0;
    const size = 500;
    for (let offset = 0; ; offset += size) {
      const { data, error } = await supabase.from('store_visits')
        .select('visit_count')
        .eq('organization_id', organizationId)
        .gte('date', range.start).lte('date', range.end)
        .order('date', { ascending: true }).order('id', { ascending: true })
        .range(offset, offset + size - 1);
      if (error) throw error;
      visits += data.reduce((sum, row) => sum + (Number(row.visit_count) || 0), 0);
      if (data.length < size) break;
    }
    return visits;
  }, { ttl: ORDERS_TTL, persist: false, forceRefresh: options.forceRefresh });
}
