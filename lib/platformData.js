// Cálculos de la sección Negocios (solo super-admin). Puros: se prueban con node --test
// (tests/platform.test.mjs). Ventas = pedidos no cancelados ni reembolsados, igual que el
// Resumen y Reportes de la app.
import { isRevenueOrderStatus } from './orderStatus.js';

const DAY = 86400000;
const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());

// Ventanas de tiempo: hoy, ayer, los últimos `days` días (incluye hoy) y los `days` anteriores.
export function platformWindows(now = new Date(), days = 30) {
  const today = startOfDay(now).getTime();
  const tomorrow = today + DAY;
  const start = today - (days - 1) * DAY;
  return { today, tomorrow, yesterday: today - DAY, start, previousStart: start - days * DAY, days };
}

/**
 * Resumen de la plataforma y una fila por negocio.
 * - totals: ventas y pedidos de hoy (y ayer), ticket de hoy, ventas del período y del anterior,
 *   negocios activos y cuántos vendieron hoy.
 * - rows: cada negocio con ventas/pedidos del período, del anterior, de hoy, visitas y su
 *   último pedido; ordenados por ventas del período.
 */
export function summarizePlatform({ organizations, orders, visits, now = new Date(), days = 30 }) {
  const w = platformWindows(now, days);
  const rows = new Map((organizations || []).map(org => [org.id, {
    id: org.id,
    name: org.name || 'Sin nombre',
    slug: org.slug || '',
    logo: org.logo_url || null,
    active: org.is_active !== false,
    closed: org.force_closed === true,
    createdAt: org.created_at || null,
    revenue: 0, orders: 0, previousRevenue: 0, todayRevenue: 0, todayOrders: 0, visits: 0, lastOrderAt: null,
  }]));
  const totals = { todayRevenue: 0, todayOrders: 0, yesterdayRevenue: 0, revenue: 0, orders: 0, previousRevenue: 0 };

  (orders || []).forEach(order => {
    const row = rows.get(order.organization_id);
    if (!row) return;
    const at = Date.parse(order.created_at);
    if (!row.lastOrderAt || order.created_at > row.lastOrderAt) row.lastOrderAt = order.created_at;
    if (!isRevenueOrderStatus(order.status)) return;
    const total = Number(order.total) || 0;
    if (at >= w.start && at < w.tomorrow) { row.revenue += total; row.orders += 1; totals.revenue += total; totals.orders += 1; }
    else if (at >= w.previousStart && at < w.start) { row.previousRevenue += total; totals.previousRevenue += total; }
    if (at >= w.today && at < w.tomorrow) { row.todayRevenue += total; row.todayOrders += 1; totals.todayRevenue += total; totals.todayOrders += 1; }
    else if (at >= w.yesterday && at < w.today) totals.yesterdayRevenue += total;
  });
  (visits || []).forEach(visit => {
    const row = rows.get(visit.organization_id);
    if (row) row.visits += Number(visit.visit_count) || 0;
  });

  const list = [...rows.values()].map(row => ({
    ...row,
    change: row.previousRevenue > 0 ? (row.revenue - row.previousRevenue) / row.previousRevenue : null,
  })).sort((a, b) => b.revenue - a.revenue || b.orders - a.orders || a.name.localeCompare(b.name));

  return {
    totals: {
      ...totals,
      ticketToday: totals.todayOrders ? totals.todayRevenue / totals.todayOrders : 0,
      change: totals.previousRevenue > 0 ? (totals.revenue - totals.previousRevenue) / totals.previousRevenue : null,
      todayChange: totals.yesterdayRevenue > 0 ? (totals.todayRevenue - totals.yesterdayRevenue) / totals.yesterdayRevenue : null,
      activeStores: list.filter(row => row.active).length,
      sellingToday: list.filter(row => row.todayOrders > 0).length,
      stores: list.length,
    },
    rows: list,
  };
}

// Búsqueda por nombre o slug, sin importar tildes ni mayúsculas.
const fold = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function filterBusinesses(rows, query) {
  const q = fold(query).trim();
  if (!q) return rows || [];
  return (rows || []).filter(row => fold(row.name).includes(q) || fold(row.slug).includes(q));
}

// Hace cuánto fue el último pedido: "hace 5 min", "hace 3 h", "ayer", "hace 4 días", "hace 2 meses".
export function lastActivity(iso, now = new Date()) {
  if (!iso) return 'Sin pedidos';
  const diff = Math.max(0, now.getTime() - Date.parse(iso));
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / DAY);
  if (days === 0) return `hace ${hours} h`;
  if (days === 1) return 'ayer';
  if (days < 31) return `hace ${days} días`;
  const months = Math.round(days / 30);
  return months === 1 ? 'hace 1 mes' : `hace ${months} meses`;
}

// Estado del negocio en palabras, para el chip de la fila.
export function businessStatus(row, now = Date.now()) {
  if (!row.active) return { tone: 'neutral', label: 'Inactivo' };
  if (row.closed) return { tone: 'warning', label: 'Cerrado' };
  if (!row.lastOrderAt || now - Date.parse(row.lastOrderAt) > 14 * DAY) return { tone: 'danger', label: 'Sin actividad' };
  return null;
}

// Enlace público de la tienda: el subdominio canónico, igual que la web (utils/tenant.js).
export const storeUrl = slug => (slug ? `https://${encodeURIComponent(String(slug).trim().toLowerCase())}.foodhub.work` : null);
