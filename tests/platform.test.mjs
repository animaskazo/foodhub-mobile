import test from 'node:test';
import assert from 'node:assert/strict';
import { businessStatus, filterBusinesses, lastActivity, platformWindows, summarizePlatform } from '../lib/platformData.js';

const now = new Date(2026, 11, 14, 15, 0);
const at = (day, hour = 13) => new Date(2026, 11, day, hour, 0).toISOString();
const organizations = [
  { id: 'a', name: 'Burger Ñuñoa', slug: 'burger-nunoa' },
  { id: 'b', name: 'Café Centro', slug: 'cafe', force_closed: true },
  { id: 'c', name: 'Pizza', slug: 'pizza', is_active: false },
];
const orders = [
  { organization_id: 'a', total: 10000, status: 'delivered', created_at: at(14, 12) },
  { organization_id: 'a', total: 5000, status: 'cancelled', created_at: at(14, 14) },
  { organization_id: 'a', total: 8000, status: 'delivered', created_at: at(13) },
  { organization_id: 'b', total: 4000, status: 'ready', created_at: at(1) },
  { organization_id: 'a', total: 6000, status: 'delivered', created_at: new Date(2026, 10, 1, 12).toISOString() },
  { organization_id: 'x', total: 99999, status: 'delivered', created_at: at(14) },
];

test('Negocios: ventanas de hoy, 30 días y anteriores', () => {
  const w = platformWindows(now, 30);
  assert.equal(new Date(w.today).getDate(), 14);
  assert.equal(new Date(w.start).toDateString(), new Date(2026, 10, 15).toDateString());
  assert.equal(new Date(w.previousStart).toDateString(), new Date(2026, 9, 16).toDateString());
});

test('Negocios: totales de la plataforma y filas por negocio', () => {
  const { totals, rows } = summarizePlatform({ organizations, orders, visits: [{ organization_id: 'a', visit_count: 40 }], now });
  assert.equal(totals.todayRevenue, 10000);
  assert.equal(totals.todayOrders, 1);
  assert.equal(totals.yesterdayRevenue, 8000);
  assert.equal(totals.revenue, 22000);
  assert.equal(totals.previousRevenue, 6000);
  assert.equal(totals.activeStores, 2);
  assert.equal(totals.sellingToday, 1);
  assert.deepEqual(rows.map(row => [row.id, row.revenue, row.orders]), [['a', 18000, 2], ['b', 4000, 1], ['c', 0, 0]]);
  assert.equal(rows[0].lastOrderAt, at(14, 14));
  assert.equal(rows[0].visits, 40);
  assert.equal(Math.round(rows[0].change * 100), 200);
});

test('Negocios: búsqueda sin tildes, actividad y estado', () => {
  const { rows } = summarizePlatform({ organizations, orders, now });
  assert.deepEqual(filterBusinesses(rows, 'ñUÑo').map(row => row.id), ['a']);
  assert.deepEqual(filterBusinesses(rows, 'cafe').map(row => row.id), ['b']);
  assert.equal(filterBusinesses(rows, '  ').length, 3);
  assert.equal(lastActivity(null, now), 'Sin pedidos');
  assert.equal(lastActivity(new Date(2026, 11, 14, 14, 50).toISOString(), now), 'hace 10 min');
  assert.equal(lastActivity(at(14, 11), now), 'hace 4 h');
  assert.equal(lastActivity(at(13, 23), now), 'ayer');
  assert.equal(lastActivity(at(9), now), 'hace 5 días');
  assert.equal(businessStatus(rows.find(row => row.id === 'c'), now.getTime()).label, 'Inactivo');
  assert.equal(businessStatus(rows.find(row => row.id === 'b'), now.getTime()).label, 'Cerrado');
  assert.equal(businessStatus(rows.find(row => row.id === 'a'), now.getTime()), null);
  assert.equal(businessStatus({ active: true, lastOrderAt: new Date(2026, 10, 20).toISOString() }, now.getTime()).label, 'Sin actividad');
});

import { storeUrl } from '../lib/platformData.js';

test('Negocios: enlace público de cada tienda', () => {
  assert.equal(storeUrl('burger-nunoa'), 'https://burger-nunoa.foodhub.work');
  assert.equal(storeUrl(' Cafe '), 'https://cafe.foodhub.work');
  assert.equal(storeUrl(''), null);
});

import { courtesyEndsAt, courtesyState, subscriptionState } from '../lib/platformData.js';

const NOW = new Date(2026, 11, 14, 12).getTime();
const inDays = n => new Date(NOW + n * 86400000).toISOString();

test('Suscripción: estados como la web', () => {
  assert.equal(subscriptionState(null, NOW).label, 'Prueba');
  assert.equal(subscriptionState({ status: 'active', next_payment_at: inDays(10) }, NOW).group, 'paying');
  assert.equal(subscriptionState({ status: 'active', cancel_at_period_end: true, cancellation_effective_at: inDays(3) }, NOW).tone, 'warning');
  assert.equal(subscriptionState({ status: 'trialing', trial_ends_at: inDays(4) }, NOW).detail, 'Quedan 4 días');
  assert.equal(subscriptionState({ status: 'trialing', trial_ends_at: inDays(-1) }, NOW).label, 'Prueba vencida');
  assert.equal(subscriptionState({ status: 'pending_payment', trial_ends_at: inDays(2) }, NOW).group, 'trial');
  assert.equal(subscriptionState({ status: 'pending_payment', trial_ends_at: inDays(-2) }, NOW).label, 'Pago pendiente');
  assert.equal(subscriptionState({ status: 'pending_payment', resumed_first_charge_at: inDays(1), trial_ends_at: inDays(5) }, NOW).label, 'Activa');
  assert.equal(subscriptionState({ status: 'past_due' }, NOW).label, 'Morosa');
  assert.equal(subscriptionState({ status: 'legacy_active' }, NOW).group, 'legacy');
  assert.equal(subscriptionState({ status: 'cancelled' }, NOW).group, 'cancelled');
  // La cortesía vigente manda, aunque la prueba haya vencido.
  const courtesy = subscriptionState({ status: 'expired', free_access: true, free_access_ends_at: inDays(20) }, NOW);
  assert.equal(courtesy.label, 'Cortesía');
  assert.match(courtesy.detail, /20 días$/);
  // Vencida la cortesía, vuelve el estado de fondo.
  assert.equal(subscriptionState({ status: 'expired', free_access: true, free_access_ends_at: inDays(-1) }, NOW).label, 'Vencida');
});

test('Cortesía: vigencia, bloqueo por cobro en curso y nueva fecha', () => {
  const active = { status: 'trialing', free_access: true, free_access_starts_at: inDays(-5), free_access_ends_at: inDays(10) };
  assert.equal(courtesyState(active, NOW).active, true);
  assert.equal(courtesyState(active, NOW).daysLeft, 10);
  assert.equal(courtesyState({ ...active, free_access_ends_at: inDays(-1) }, NOW).expired, true);
  assert.equal(courtesyState({ status: 'active' }, NOW).canGrant, false);
  assert.equal(courtesyState({ status: 'expired' }, NOW).canGrant, true);
  assert.equal(courtesyState(null, NOW).canGrant, false);
  // Extender suma desde el término vigente; otorgar, desde hoy.
  assert.equal(courtesyEndsAt(active, 30, NOW), inDays(40));
  assert.equal(courtesyEndsAt({ status: 'expired' }, 7, NOW), inDays(7));
});

test('Negocios: estado de suscripción por fila', () => {
  const { rows } = summarizePlatform({
    organizations: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }],
    orders: [], subscriptions: [{ organization_id: 'a', status: 'active' }, { organization_id: 'b', status: 'past_due' }],
    now: new Date(NOW),
  });
  assert.equal(rows.find(row => row.id === 'c').subscription.group, 'trial');
  assert.equal(rows.find(row => row.id === 'b').subscription.label, 'Morosa');
  assert.equal(summarizePlatform({ organizations: [{ id: 'a' }], orders: [], now: new Date(NOW) }).rows[0].subscription, null);
});

import { filterTodayOrders, summarizeTodayOrders } from '../lib/platformData.js';

test('Pedidos de hoy: une negocio, ordena y resume', () => {
  const orgs = [{ id: 'a', name: 'Burger Ñuñoa' }, { id: 'b', name: 'Café' }];
  const today = summarizeTodayOrders([
    { id: 1, organization_id: 'a', order_number: 10, total: 5000, status: 'delivered', created_at: '2026-12-16T12:00:00Z', order_type: 'online', delivery_type: 'delivery', customer_name: 'Ana' },
    { id: 2, organization_id: 'b', order_number: 7, total: 3000, status: 'pending', created_at: '2026-12-16T13:00:00Z', order_type: 'pos', delivery_type: 'pickup' },
    { id: 3, organization_id: 'a', order_number: 11, total: 9000, status: 'cancelled', created_at: '2026-12-16T11:00:00Z' },
  ], orgs);
  assert.deepEqual(today.rows.map(row => row.id), [2, 1, 3]);
  assert.equal(today.count, 3);
  assert.equal(today.revenue, 8000);
  assert.equal(today.stores, 2);
  assert.equal(today.open, 1);
  assert.equal(today.rows[1].channelLabel, 'Online · Delivery');
  assert.equal(today.rows[0].business, 'Café');
  assert.deepEqual(filterTodayOrders(today.rows, 'nunoa').map(row => row.id), [1, 3]);
  assert.deepEqual(filterTodayOrders(today.rows, '#7').map(row => row.id), [2]);
  assert.deepEqual(filterTodayOrders(today.rows, 'ana').map(row => row.id), [1]);
});
