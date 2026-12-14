import { supabase } from './supabase';
import { cachedFetch, peekCache } from './cache';

const REPORT_TTL = 60 * 1000;
const ORDER_FIELDS = 'id, created_at, total, status, order_type, delivery_type, payments(method, status, amount), order_items(product_id, product_name, quantity, unit_price, parent_item_id, item_type)';
const keyOf = (branchIds, bounds) => `reports:v1:${[...branchIds].sort().join(',')}:${bounds.previousStart}:${bounds.end}`;

// Pedidos del período y del anterior (para comparar), con ítems y pagos, y los turnos
// de caja que empezaron en el período. Paginado de a 500 como el Resumen.
export async function getReport({ branchIds, organizationId, bounds }, options = {}) {
  if (!branchIds?.length) return { orders: [], shifts: [] };
  return cachedFetch(keyOf(branchIds, bounds), async () => {
    const orders = [];
    const size = 500;
    for (let offset = 0; ; offset += size) {
      const { data, error } = await supabase.from('orders').select(ORDER_FIELDS)
        .in('branch_id', branchIds)
        .gte('created_at', bounds.previousStart).lt('created_at', bounds.end)
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(offset, offset + size - 1);
      if (error) throw error;
      orders.push(...data);
      if (data.length < size) break;
    }
    const { data: shifts, error } = await supabase.from('shifts')
      .select('id, start_time, end_time, status, starting_balance, ending_balance, reported_balance, total_sales')
      .eq('organization_id', organizationId)
      .gte('start_time', bounds.start).lt('start_time', bounds.end)
      .order('start_time', { ascending: false });
    // Sin permiso o sin módulo de caja: los reportes de ventas siguen funcionando.
    return { orders, shifts: error ? [] : (shifts || []) };
  }, { ttl: REPORT_TTL, persist: false, forceRefresh: options.forceRefresh });
}

export const peekReport = ({ branchIds, bounds }) => (branchIds?.length ? peekCache?.(keyOf(branchIds, bounds)) : null);
