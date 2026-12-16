// Cálculos de la sección Negocios (solo super-admin). Puros: se prueban con node --test
// (tests/platform.test.mjs). Ventas = pedidos no cancelados ni reembolsados, igual que el
// Resumen y Reportes de la app.
import { isRevenueOrderStatus } from './orderStatus.js';
import { classifyOrderChannel } from './orderChannel.js';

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
export function summarizePlatform({ organizations, orders, visits, subscriptions, now = new Date(), days = 30 }) {
  const w = platformWindows(now, days);
  const subs = subscriptions ? new Map(subscriptions.map(sub => [sub.organization_id, sub])) : null;
  const rows = new Map((organizations || []).map(org => [org.id, {
    id: org.id,
    name: org.name || 'Sin nombre',
    slug: org.slug || '',
    logo: org.logo_url || null,
    active: org.is_active !== false,
    closed: org.force_closed === true,
    createdAt: org.created_at || null,
    subscription: subs ? subscriptionState(subs.get(org.id) || null, now.getTime()) : null,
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

// ── Suscripción y cortesía ────────────────────────────────────────────────────────────
// Misma lógica que la web (src/services/subscription.js): una cortesía vigente manda sobre
// todo; una suscripción retomada que espera su primer cobro cuenta como activa hasta
// trial_ends_at; una prueba o un pago pendiente dentro del plazo cuentan como prueba.
const TRIAL_DAYS = 15;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const BILLING_STATES = ['active', 'pending_card', 'pending_payment', 'past_due'];
const daysUntil = (iso, now) => Math.max(0, Math.ceil((Date.parse(iso) - now) / DAY));
const SHORT_DATE = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short' });
const shortDate = iso => SHORT_DATE.format(new Date(iso)).replace(/\./g, '');

export function courtesyActive(sub, now = Date.now()) {
  if (!sub?.free_access) return false;
  const starts = sub.free_access_starts_at ? Date.parse(sub.free_access_starts_at) : -Infinity;
  const ends = sub.free_access_ends_at ? Date.parse(sub.free_access_ends_at) : Infinity;
  return starts <= now && ends > now;
}

/**
 * Estado de la suscripción para mostrar: { key, group, label, tone, detail }.
 * group agrupa para el resumen: paying, trial, courtesy, attention, legacy, cancelled.
 */
export function subscriptionState(sub, now = Date.now()) {
  if (courtesyActive(sub, now)) {
    const ends = sub.free_access_ends_at;
    return { key: 'complimentary', group: 'courtesy', label: 'Cortesía', tone: 'info',
      detail: ends ? `Hasta el ${shortDate(ends)} · ${plural(daysUntil(ends, now), 'día', 'días')}` : 'Sin vencimiento' };
  }
  if (!sub) return { key: 'trialing', group: 'trial', label: 'Prueba', tone: 'info', detail: `${TRIAL_DAYS} días de prueba` };
  const trialEnd = sub.trial_ends_at ? Date.parse(sub.trial_ends_at) : 0;
  if (sub.status === 'active') {
    const detail = sub.cancel_at_period_end && sub.cancellation_effective_at ? `Se cancela el ${shortDate(sub.cancellation_effective_at)}`
      : sub.next_payment_at ? `Próximo cobro el ${shortDate(sub.next_payment_at)}` : null;
    return { key: 'active', group: 'paying', label: 'Activa', tone: sub.cancel_at_period_end ? 'warning' : 'ok', detail };
  }
  if (sub.resumed_first_charge_at && ['trialing', 'pending_payment'].includes(sub.status)) {
    return now < trialEnd
      ? { key: 'resumed', group: 'paying', label: 'Activa', tone: 'ok', detail: `Retomada · primer cobro el ${shortDate(sub.resumed_first_charge_at)}` }
      : { key: 'expired', group: 'attention', label: 'Vencida', tone: 'danger', detail: 'No se confirmó el primer cobro' };
  }
  if (sub.status === 'trialing') {
    const end = sub.trial_ends_at ? trialEnd : now + TRIAL_DAYS * DAY;
    return end > now
      ? { key: 'trialing', group: 'trial', label: 'Prueba', tone: 'info', detail: `Quedan ${plural(Math.ceil((end - now) / DAY), 'día', 'días')}` }
      : { key: 'trial_expired', group: 'attention', label: 'Prueba vencida', tone: 'danger', detail: `Terminó el ${shortDate(sub.trial_ends_at)}` };
  }
  if (sub.status === 'pending_card' || sub.status === 'pending_payment') {
    const what = sub.status === 'pending_card' ? 'Registrando tarjeta' : 'Esperando el pago';
    return trialEnd > now
      ? { key: 'trialing', group: 'trial', label: 'Prueba', tone: 'info', detail: `${what} · quedan ${plural(daysUntil(sub.trial_ends_at, now), 'día', 'días')}` }
      : { key: sub.status, group: 'attention', label: sub.status === 'pending_card' ? 'Sin tarjeta' : 'Pago pendiente', tone: 'warning', detail: what };
  }
  if (sub.status === 'past_due') return { key: 'past_due', group: 'attention', label: 'Morosa', tone: 'danger', detail: sub.payment_failure_reason || 'El último cobro falló' };
  if (sub.status === 'expired') return { key: 'expired', group: 'attention', label: 'Vencida', tone: 'danger', detail: null };
  if (sub.status === 'cancelled') return { key: 'cancelled', group: 'cancelled', label: 'Cancelada', tone: 'neutral', detail: sub.cancellation_effective_at ? `Desde el ${shortDate(sub.cancellation_effective_at)}` : null };
  if (sub.status === 'legacy_active') return { key: 'legacy_active', group: 'legacy', label: 'Plan anterior', tone: 'ok', detail: 'Acceso previo a los cobros con Flow' };
  return { key: sub.status || 'unknown', group: 'attention', label: 'Desconocido', tone: 'neutral', detail: null };
}

/**
 * Cortesía: vigente, vencida o ninguna; días que quedan y si se puede otorgar o extender.
 * La base rechaza otorgarla mientras hay un cobro de Flow en curso (BILLING_STATES).
 */
export function courtesyState(sub, now = Date.now()) {
  const active = courtesyActive(sub, now);
  const blocked = BILLING_STATES.includes(sub?.status);
  return {
    active,
    expired: !!(sub?.free_access && sub.free_access_ends_at && !active),
    startsAt: sub?.free_access_starts_at || null,
    endsAt: sub?.free_access_ends_at || null,
    daysLeft: active && sub.free_access_ends_at ? daysUntil(sub.free_access_ends_at, now) : null,
    note: sub?.free_access_note || null,
    canGrant: !!sub && !blocked,
    blockedReason: !sub ? 'El negocio no tiene registro de suscripción.'
      : blocked ? 'Tiene un cobro de Flow en curso. Primero hay que resolverlo o cancelarlo desde la web.' : null,
  };
}

// Nueva fecha de término: extiende desde el término vigente o parte desde hoy.
export function courtesyEndsAt(sub, days, now = Date.now()) {
  const base = courtesyActive(sub, now) && sub.free_access_ends_at ? Date.parse(sub.free_access_ends_at) : now;
  return new Date(base + days * DAY).toISOString();
}

export const COURTESY_ACTIONS = { grant: 'Otorgada', extend: 'Extendida', revoke: 'Revocada' };

// ── Pedidos de hoy en toda la plataforma ──────────────────────────────────────────────
const CHANNEL_NAMES = { pickup: 'Retiro', delivery: 'Delivery', local: 'Local', other: 'Otros' };
const ORIGIN_NAMES = { online: 'Online', whatsapp: 'WhatsApp' };

/**
 * Une cada pedido con su negocio y resume el día: pedidos, ventas (sin anulados ni
 * reembolsados), negocios con pedidos y cuántos siguen abiertos (sin terminar).
 */
export function summarizeTodayOrders(orders, organizations) {
  const orgs = new Map((organizations || []).map(org => [org.id, org]));
  const rows = (orders || []).map(order => {
    const org = orgs.get(order.organization_id);
    const channel = classifyOrderChannel(order);
    return {
      ...order,
      business: org?.name || 'Negocio',
      logo: org?.logo_url || null,
      channel,
      channelLabel: [ORIGIN_NAMES[String(order.order_type || '').toLowerCase()], CHANNEL_NAMES[channel]].filter(Boolean).join(' · '),
    };
  }).sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  const counted = rows.filter(row => isRevenueOrderStatus(row.status));
  return {
    rows,
    count: rows.length,
    revenue: counted.reduce((sum, row) => sum + (Number(row.total) || 0), 0),
    stores: new Set(rows.map(row => row.organization_id)).size,
    open: rows.filter(row => ['pending', 'confirmed', 'preparing', 'scheduled'].includes(row.status)).length,
  };
}

// Búsqueda en pedidos: negocio, cliente o número (con o sin #).
export function filterTodayOrders(rows, query) {
  const q = fold(query).trim().replace(/^#/, '');
  if (!q) return rows || [];
  return (rows || []).filter(row => fold(row.business).includes(q) || fold(row.customer_name).includes(q) || String(row.order_number ?? '') === q);
}
