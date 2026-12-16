import { supabase } from './supabase';
import { cachedFetch, invalidateCache } from './cache';

// Super-admin de la plataforma: el mismo criterio que la web (tabla super_admins).
// La RLS de la base le deja leer negocios, pedidos, equipo y catálogo de todos.
// La sección es de lectura, salvo la cortesía, que pasa por la misma Edge Function de la web.

const TTL = 60 * 1000;
const PAGE = 1000;
let known = null; // { userId, value }

export const peekSuperAdmin = userId => (known && known.userId === userId ? known.value : null);
export const clearSuperAdmin = () => { known = null; };

export async function checkSuperAdmin(userId) {
  if (!userId) return false;
  try {
    const { data, error } = await supabase.from('super_admins').select('user_id').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    known = { userId, value: !!data };
  } catch {
    // Sin respuesta: no se muestra la sección (la RLS protege igual los datos).
    known = { userId, value: false };
  }
  return known.value;
}

async function optional(run) {
  try {
    return { data: await run(), error: null };
  } catch (error) {
    return { data: null, error: error?.message || 'No disponible' };
  }
}

async function paged(build) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await build().range(offset, offset + PAGE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

const SUBSCRIPTION_COLUMNS = 'organization_id, status, trial_started_at, trial_ends_at, flow_plan_name, flow_plan_amount, flow_plan_currency, flow_plan_interval, flow_plan_interval_count, flow_card_type, flow_card_last4, current_period_end, subscribed_at, next_payment_at, last_payment_at, flow_morose, payment_failure_reason, scheduled_plan_name, scheduled_plan_change_at, cancel_at_period_end, cancellation_requested_at, cancellation_effective_at, resumed_first_charge_at, free_access, free_access_starts_at, free_access_ends_at, free_access_note, updated_at';

const isoDay = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

// Todos los negocios, sus pedidos de los últimos 2×`days` días (para comparar) y las
// visitas de la tienda online del período.
export function getPlatformOverview({ days = 30 } = {}, options = {}) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const since = new Date(today); since.setDate(since.getDate() - (2 * days - 1));
  const visitsSince = new Date(today); visitsSince.setDate(visitsSince.getDate() - (days - 1));
  return cachedFetch(`platform:overview:${days}:${isoDay(today)}`, async () => {
    const { data: organizations, error } = await supabase.from('organizations')
      .select('id, name, slug, logo_url, is_active, force_closed, created_at')
      .order('created_at', { ascending: false });
    if (error) throw error;
    const [orders, visits, subscriptions] = await Promise.all([
      optional(() => paged(() => supabase.from('orders')
        .select('id, organization_id, total, status, created_at')
        .gte('created_at', since.toISOString())
        .order('created_at', { ascending: false }).order('id', { ascending: true }))),
      optional(() => paged(() => supabase.from('store_visits')
        .select('organization_id, visit_count, date')
        .gte('date', isoDay(visitsSince))
        .order('date', { ascending: true }))),
      optional(() => paged(() => supabase.from('organization_subscriptions')
        .select('organization_id, status, trial_ends_at, next_payment_at, cancel_at_period_end, cancellation_effective_at, resumed_first_charge_at, payment_failure_reason, free_access, free_access_starts_at, free_access_ends_at')
        .order('organization_id', { ascending: true }))),
    ]);
    return {
      organizations: organizations || [], orders: orders.data || [], ordersError: orders.error, visits: visits.data || [], visitsError: visits.error,
      subscriptions: subscriptions.data, subscriptionsError: subscriptions.error,
    };
  }, { ttl: TTL, persist: false, forceRefresh: options.forceRefresh });
}

// Detalle de un negocio: datos y configuración, equipo, pedidos de los últimos 2×`days`
// días, visitas, productos y los últimos pedidos con su detalle. Cada parte por separado.
export function getBusinessDetail(organizationId, { days = 30 } = {}, options = {}) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const since = new Date(today); since.setDate(since.getDate() - (2 * days - 1));
  const visitsSince = new Date(today); visitsSince.setDate(visitsSince.getDate() - (days - 1));
  return cachedFetch(`platform:business:${organizationId}:${days}:${isoDay(today)}`, async () => {
    const [organization, staff, orders, visits, products, recent, subscription, courtesyHistory, payments] = await Promise.all([
      optional(async () => {
        const { data, error } = await supabase.from('organizations')
          .select('id, name, slug, logo_url, phone, email, address, plan, is_active, force_closed, closed_message, created_at, whatsapp_inbox_enabled, uber_enabled, dine_in_enabled, delivery_modes')
          .eq('id', organizationId).maybeSingle();
        if (error) throw error;
        return data;
      }),
      optional(async () => {
        const { data, error } = await supabase.from('staff')
          .select('id, full_name, role, is_active, created_at')
          .eq('organization_id', organizationId).order('created_at', { ascending: true });
        if (error) throw error;
        return data || [];
      }),
      optional(() => paged(() => supabase.from('orders')
        .select('id, created_at, total, status, order_type, delivery_type, payments(method, status, amount), order_items(product_id, product_name, quantity, unit_price, parent_item_id, item_type)')
        .eq('organization_id', organizationId)
        .gte('created_at', since.toISOString())
        .order('created_at', { ascending: false }).order('id', { ascending: true }))),
      optional(async () => {
        const { data, error } = await supabase.from('store_visits').select('visit_count')
          .eq('organization_id', organizationId).gte('date', isoDay(visitsSince));
        if (error) throw error;
        return (data || []).reduce((sum, row) => sum + (Number(row.visit_count) || 0), 0);
      }),
      optional(async () => {
        const { data, error } = await supabase.from('products').select('id, status').eq('organization_id', organizationId).limit(2000);
        if (error) throw error;
        return { total: (data || []).length, available: (data || []).filter(product => product.status === 'available').length };
      }),
      optional(async () => {
        const { data, error } = await supabase.from('orders')
          .select('id, order_number, created_at, total, status, order_type, delivery_type, customer_name')
          .eq('organization_id', organizationId)
          .order('created_at', { ascending: false }).limit(8);
        if (error) throw error;
        return data || [];
      }),
      optional(async () => {
        const { data, error } = await supabase.from('organization_subscriptions').select(SUBSCRIPTION_COLUMNS)
          .eq('organization_id', organizationId).maybeSingle();
        if (error) throw error;
        return data;
      }),
      optional(async () => {
        const { data, error } = await supabase.from('complimentary_access_events')
          .select('id, action, starts_at, ends_at, note, created_at')
          .eq('organization_id', organizationId).order('created_at', { ascending: false }).limit(5);
        if (error) throw error;
        return data || [];
      }),
      optional(async () => {
        const { data, error } = await supabase.from('subscription_payment_events')
          .select('id, flow_status, amount, currency, paid_at, received_at')
          .eq('organization_id', organizationId).order('received_at', { ascending: false }).limit(5);
        if (error) throw error;
        return data || [];
      }),
    ]);
    return { organization, staff, orders, visits, products, recent, subscription, courtesyHistory, payments };
  }, { ttl: TTL, persist: false, forceRefresh: options.forceRefresh });
}

// Otorga, extiende (grant con una fecha posterior) o revoca la cortesía de un negocio.
// La Edge Function valida que quien llama sea super-admin y deja el registro en el historial.
export async function manageCourtesy({ organizationId, action, endsAt = null, note = '' }) {
  const { data, error } = await supabase.functions.invoke('manage-complimentary-access', {
    body: { organizationId, action, endsAt, note: note.trim() },
  });
  if (error) {
    let message = '';
    try { message = (await error.context?.json?.())?.error || ''; } catch { /* sin cuerpo */ }
    throw new Error(message || 'No se pudo guardar la cortesía. Inténtalo de nuevo.');
  }
  if (data?.error) throw new Error(data.error);
  invalidateCache('platform:');
  return data;
}

// Pedidos de hoy de todos los negocios (livianos: sin productos). Se pagina para no
// perder pedidos en días con mucho movimiento.
export function getPlatformTodayOrders(options = {}) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return cachedFetch(`platform:today:${isoDay(today)}`, () => paged(() => supabase.from('orders')
    .select('id, organization_id, order_number, status, total, order_type, delivery_type, customer_name, created_at')
    .gte('created_at', today.toISOString())
    .order('created_at', { ascending: false }).order('id', { ascending: true })),
  { ttl: 30 * 1000, persist: false, forceRefresh: options.forceRefresh });
}

// Un pedido completo de cualquier negocio, para el detalle (solo lectura).
const PLATFORM_ORDER = 'id, organization_id, order_number, status, total, subtotal, tax_amount, discount_amount, delivery_fee, order_type, delivery_type, customer_name, customer_phone, delivery_address, delivery_notes, notes, scheduled_at, confirmed_at, ready_at, delivered_at, cancellation_reason, created_at, organizations(name, logo_url, slug), order_items(id, product_name, quantity, unit_price, total_price, parent_item_id, order_item_variants(variant_option_name), order_item_ingredients(ingredient_name)), payments(method, status, amount, tip_amount)';
export function getPlatformOrder(id, options = {}) {
  return cachedFetch(`platform:order:${id}`, async () => {
    const { data, error } = await supabase.from('orders').select(PLATFORM_ORDER).eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('No se encontró el pedido.');
    return data;
  }, { ttl: 30 * 1000, persist: false, forceRefresh: options.forceRefresh });
}
