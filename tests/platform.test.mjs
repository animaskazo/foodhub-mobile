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
