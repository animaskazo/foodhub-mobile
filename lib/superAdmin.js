import { supabase } from './supabase';
import { cachedFetch } from './cache';

// Super-admin de la plataforma: el mismo criterio que la web (tabla super_admins).
// La RLS de la base le deja leer negocios, pedidos, equipo y catálogo de todos.
// Esta sección es solo de lectura.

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
    const [orders, visits] = await Promise.all([
      optional(() => paged(() => supabase.from('orders')
        .select('id, organization_id, total, status, created_at')
        .gte('created_at', since.toISOString())
        .order('created_at', { ascending: false }).order('id', { ascending: true }))),
      optional(() => paged(() => supabase.from('store_visits')
        .select('organization_id, visit_count, date')
        .gte('date', isoDay(visitsSince))
        .order('date', { ascending: true }))),
    ]);
    return { organizations: organizations || [], orders: orders.data || [], ordersError: orders.error, visits: visits.data || [], visitsError: visits.error };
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
    const [organization, staff, orders, visits, products, recent] = await Promise.all([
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
    ]);
    return { organization, staff, orders, visits, products, recent };
  }, { ttl: TTL, persist: false, forceRefresh: options.forceRefresh });
}
