import { supabase } from './supabase';
import { cachedFetch, peekCache } from './cache';
import { shiftDate } from './dateRange';

const REPORT_TTL = 60 * 1000;
const PAGE = 500;
const ORDER_FIELDS = [
  'id, order_number, created_at, total, discount_amount, status, order_type, delivery_type',
  'customer_id, customer_name, customer_phone',
  'confirmed_at, ready_at, delivered_at, cancellation_reason',
  'payments(method, status, amount)',
  'order_items(product_id, product_name, quantity, unit_price, parent_item_id, item_type, discount_amount, discount_source)',
].join(', ');
const branchKey = branchIds => [...branchIds].sort().join(',');
const keyOf = (branchIds, bounds) => `reports:v2:${branchKey(branchIds)}:${bounds.previousStart}:${bounds.end}`;

// Una consulta opcional: si falla (permisos, tabla o columna que falta) solo su tarjeta
// muestra "No disponible" y el resto del reporte sigue funcionando.
async function optional(run) {
  try {
    return { data: await run(), error: null };
  } catch (error) {
    return { data: null, error: error?.message || 'No disponible' };
  }
}

// Pedidos del período y del anterior (para comparar), con ítems y pagos, y los turnos
// de caja que empezaron en el período. Paginado de a 500 como el Resumen.
export async function getReport({ branchIds, organizationId, bounds }, options = {}) {
  if (!branchIds?.length) return { orders: [], shifts: [], shiftsError: null };
  return cachedFetch(keyOf(branchIds, bounds), async () => {
    const orders = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await supabase.from('orders').select(ORDER_FIELDS)
        .in('branch_id', branchIds)
        .gte('created_at', bounds.previousStart).lt('created_at', bounds.end)
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(offset, offset + PAGE - 1);
      if (error) throw error;
      orders.push(...data);
      if (data.length < PAGE) break;
    }
    const shifts = await optional(async () => {
      const { data, error } = await supabase.from('shifts')
        .select('id, start_time, end_time, status, starting_balance, ending_balance, reported_balance, total_sales')
        .eq('organization_id', organizationId)
        .gte('start_time', bounds.start).lt('start_time', bounds.end)
        .order('start_time', { ascending: false });
      if (error) throw error;
      return data || [];
    });
    return { orders, shifts: shifts.data || [], shiftsError: shifts.error };
  }, { ttl: REPORT_TTL, persist: false, forceRefresh: options.forceRefresh });
}

export const peekReport = ({ branchIds, bounds }) => (branchIds?.length ? peekCache?.(keyOf(branchIds, bounds)) : null);

// ── Datos extra por pestaña: se piden al abrirla por primera vez ───────────

// Ventas: visitas a la tienda online en el período (para la conversión).
export function getSalesExtras({ organizationId, range }, options = {}) {
  return cachedFetch(`reports:sales:${organizationId}:${range.start}:${range.end}`, async () => ({
    visits: await optional(async () => {
      let visits = 0;
      for (let offset = 0; ; offset += PAGE) {
        const { data, error } = await supabase.from('store_visits').select('visit_count')
          .eq('organization_id', organizationId)
          .gte('date', range.start).lte('date', range.end)
          .order('date', { ascending: true }).range(offset, offset + PAGE - 1);
        if (error) throw error;
        visits += data.reduce((sum, row) => sum + (Number(row.visit_count) || 0), 0);
        if (data.length < PAGE) break;
      }
      return visits;
    }),
  }), { ttl: REPORT_TTL, persist: false, forceRefresh: options.forceRefresh });
}

// Operación: insumos activos con mínimo definido (el filtro "bajo el mínimo" es puro).
export function getOperationExtras({ organizationId }, options = {}) {
  return cachedFetch(`reports:operation:${organizationId}`, async () => ({
    inventory: await optional(async () => {
      const { data, error } = await supabase.from('inventory_items')
        .select('id, name, unit, stock_quantity, low_stock_threshold, is_active')
        .eq('organization_id', organizationId).eq('is_active', true)
        .not('low_stock_threshold', 'is', null)
        .limit(1000);
      if (error) throw error;
      return data || [];
    }),
  }), { ttl: REPORT_TTL, persist: false, forceRefresh: options.forceRefresh });
}

// Ganancia: gastos que pueden caer en el período anterior o el actual (los recurrentes
// se traen todos y se prorratean en lib/reportData) y el costo de los productos vendidos.
export function getProfitExtras({ organizationId, branchIds, range, previousRange, productIds }, options = {}) {
  const ids = [...new Set((productIds || []).filter(Boolean))].sort();
  return cachedFetch(`reports:profit:${organizationId}:${branchKey(branchIds)}:${previousRange.start}:${range.end}:${ids.length}`, async () => {
    const [expenses, costs] = await Promise.all([
      optional(async () => {
        const { data, error } = await supabase.from('expenses')
          .select('id, amount, expense_date, category_id, is_recurring, recurrence, recurrence_end, branch_id, expense_categories(id, name, type, color)')
          .eq('organization_id', organizationId)
          .lte('expense_date', range.end)
          .or(`is_recurring.eq.true,expense_date.gte.${previousRange.start}`)
          .limit(2000);
        if (error) throw error;
        // Gastos del negocio (sin sucursal) o de las sucursales del usuario.
        return (data || []).filter(row => !row.branch_id || branchIds.includes(row.branch_id));
      }),
      optional(async () => {
        const rows = [];
        for (let index = 0; index < ids.length; index += 150) {
          const { data, error } = await supabase.from('products').select('id, cost_price')
            .in('id', ids.slice(index, index + 150));
          if (error) throw error;
          rows.push(...(data || []));
        }
        return rows;
      }),
    ]);
    return { expenses, costs };
  }, { ttl: REPORT_TTL, persist: false, forceRefresh: options.forceRefresh });
}

// Clientes: pedidos anteriores al período de los clientes que aparecen (para saber si
// vuelven) y las reseñas del período.
export function getCustomerExtras({ organizationId, branchIds, bounds, customerIds, phones }, options = {}) {
  const idList = [...new Set(customerIds || [])].sort();
  const phoneList = [...new Set(phones || [])].sort();
  return cachedFetch(`reports:customers:${organizationId}:${branchKey(branchIds)}:${bounds.previousStart}:${bounds.end}:${idList.length}:${phoneList.length}`, async () => {
    const [history, reviews] = await Promise.all([
      optional(async () => {
        const rows = [];
        const lookups = [
          ...chunks(idList, 100).map(list => query => query.in('customer_id', list)),
          ...chunks(phoneList, 100).map(list => query => query.in('customer_phone', list)),
        ];
        for (const filter of lookups) {
          const { data, error } = await filter(supabase.from('orders')
            .select('customer_id, customer_phone, created_at, status')
            .in('branch_id', branchIds).lt('created_at', bounds.start))
            .order('created_at', { ascending: true }).limit(1000);
          if (error) throw error;
          rows.push(...(data || []));
        }
        return rows;
      }),
      optional(async () => {
        const { data, error } = await supabase.from('order_reviews')
          .select('id, order_id, rating, comment, order_number, customer_name, submitted_at')
          .eq('organization_id', organizationId)
          .gte('submitted_at', bounds.start).lt('submitted_at', bounds.end)
          .order('submitted_at', { ascending: false }).limit(1000);
        if (error) throw error;
        return data || [];
      }),
    ]);
    return { history, reviews };
  }, { ttl: REPORT_TTL, persist: false, forceRefresh: options.forceRefresh });
}

function chunks(list, size) {
  const out = [];
  for (let index = 0; index < list.length; index += size) out.push(list.slice(index, index + size));
  return out;
}

// Rango del período anterior (mismo largo), en fechas locales.
export function previousRangeOf(range) {
  const days = Math.round((Date.parse(`${range.end}T00:00:00`) - Date.parse(`${range.start}T00:00:00`)) / 86400000) + 1;
  return { start: shiftDate(range.start, -days), end: shiftDate(range.start, -1) };
}
