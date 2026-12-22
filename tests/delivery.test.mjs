import test from 'node:test';
import assert from 'node:assert/strict';
import { amountToCollect, canDeliver, groupDriverReady, waitingLabel, elapsedLabel, weekDeliveries, orderNumberLabel, deliveryPhotoPath, driverItems, shortCustomerName, driverDaySummary, driverStep, driverTabOf, isOwnDelivery, visibleToDriver } from '../lib/delivery.js';

test('solo el reparto propio cuenta para el repartidor', () => {
  assert.equal(isOwnDelivery({ delivery_type: 'delivery', delivery_provider: 'own' }), true);
  assert.equal(isOwnDelivery({ delivery_type: 'delivery', delivery_provider: null }), true);
  assert.equal(isOwnDelivery({ delivery_type: 'delivery', delivery_provider: 'uber_direct' }), false);
  assert.equal(isOwnDelivery({ delivery_type: 'delivery', uber_delivery_id: 'u1' }), false);
  assert.equal(isOwnDelivery({ delivery_type: 'pickup', order_type: 'online' }), false);
  assert.equal(isOwnDelivery({ order_type: 'table' }), false);
});

test('el repartidor solo ve y entrega pedidos listos', () => {
  const order = status => ({ delivery_type: 'delivery', status });
  assert.equal(canDeliver(order('ready')), true);
  for (const status of ['pending', 'confirmed', 'preparing', 'scheduled', 'delivered', 'cancelled', 'refunded']) {
    assert.equal(canDeliver(order(status)), false, status);
    assert.equal(visibleToDriver(order(status), 'me'), false, status);
  }
});

test('la foto de entrega usa el id del pedido', () => {
  assert.equal(deliveryPhotoPath('9b1d-42'), 'deliveries/9b1d-42.jpg');
  assert.throws(() => deliveryPhotoPath('../x'));
  assert.throws(() => deliveryPhotoPath(''));
});

test('el repartidor ve los libres y los suyos, y toma antes de entregar', () => {
  const free = { delivery_type: 'delivery', status: 'ready', driver_id: null };
  const mine = { ...free, driver_id: 'me' };
  const other = { ...free, driver_id: 'otro' };
  assert.equal(visibleToDriver(free, 'me'), true);
  assert.equal(visibleToDriver(mine, 'me'), true);
  assert.equal(visibleToDriver(other, 'me'), false);
  assert.equal(visibleToDriver({ ...free, delivery_provider: 'uber_direct' }, 'me'), false);
  assert.equal(driverStep(free, 'me'), 'take');
  assert.equal(driverStep(mine, 'me'), 'deliver');
  assert.equal(driverStep(other, 'me'), null);
  assert.equal(driverStep({ ...mine, status: 'delivered' }, 'me'), null);
  assert.equal(driverStep(free, null), null);
});

test('columnas del repartidor: listos y entregados por él', () => {
  const base = { delivery_type: 'delivery' };
  assert.equal(driverTabOf({ ...base, status: 'ready' }, 'me'), 'ready');
  assert.equal(driverTabOf({ ...base, status: 'ready', driver_id: 'me' }, 'me'), 'ready');
  assert.equal(driverTabOf({ ...base, status: 'delivered', driver_id: 'me' }, 'me'), 'delivered');
  assert.equal(driverTabOf({ ...base, status: 'delivered', driver_id: 'otro' }, 'me'), null);
  assert.equal(driverTabOf({ ...base, status: 'delivered', driver_id: null }, 'me'), null);
  assert.equal(driverTabOf({ ...base, status: 'preparing' }, 'me'), null);
  assert.equal(driverTabOf({ ...base, status: 'ready' }, null), null);
});

test('resumen del día del repartidor', () => {
  const delivered = [
    { total: 10000, picked_up_at: '2026-12-21T12:00:00Z', delivered_at: '2026-12-21T12:20:00Z' },
    { total: '5000', picked_up_at: '2026-12-21T13:00:00Z', delivered_at: '2026-12-21T13:30:00Z' },
    { total: 2000, picked_up_at: null, delivered_at: '2026-12-21T14:00:00Z' },
  ];
  const ready = [
    { delivery_type: 'delivery', status: 'ready' },
    { delivery_type: 'delivery', status: 'ready', driver_id: 'me' },
    { delivery_type: 'delivery', status: 'ready', driver_id: 'otro' },
    { delivery_type: 'delivery', status: 'ready', delivery_provider: 'uber_direct' },
  ];
  assert.deepEqual(driverDaySummary(delivered, ready, 'me'),
    { deliveredCount: 3, deliveredTotal: 17000, waiting: 1, onTheWay: 1, avgMinutes: 25 });
  assert.equal(driverDaySummary([], [], 'me').avgMinutes, null);
});

test('privacidad del repartidor: nombre corto, cobro pendiente y productos sin precio', () => {
  assert.equal(shortCustomerName('María José González'), 'María G.');
  assert.equal(shortCustomerName('pedro'), 'pedro');
  assert.equal(shortCustomerName('  '), 'Cliente');
  assert.equal(amountToCollect({ total: 12000, payments: [] }), 12000);
  assert.equal(amountToCollect({ total: 12000, payments: [{ status: 'paid', amount: 12000 }] }), 0);
  assert.equal(amountToCollect({ total: 12000, payments: [{ status: 'pending', amount: 12000 }, { status: 'paid', amount: 2000 }] }), 10000);
  const items = driverItems({ order_items: [{ product_name: 'Burger', quantity: 2, unit_price: 5000,
    order_item_variants: [{ variant_option_name: 'Doble' }], order_item_ingredients: [{ ingredient_name: 'Queso' }] }] });
  assert.deepEqual(items, [{ key: '0', qty: 2, name: 'Burger', detail: 'Doble · + Queso' }]);
});

test('Listos del repartidor: En camino y Por tomar, los más antiguos arriba', () => {
  const o = (id, extra) => ({ id, delivery_type: 'delivery', status: 'ready', total: 1000, created_at: `2026-12-2${id}T10:00:00Z`, ...extra });
  const sections = groupDriverReady([o(3), o(1), o(2, { driver_id: 'me' }), o(4, { driver_id: 'otro' }), o(5, { status: 'delivered', driver_id: 'me' })], 'me');
  assert.deepEqual(sections.map(section => [section.title, section.data.map(order => order.id)]), [['En camino', [2]], ['Por tomar', [1, 3]]]);
  assert.equal(sections[1].total, 2000);
});

test('tiempo de espera del pedido listo', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  assert.equal(waitingLabel({ ready_at: '2026-12-22T11:59:40Z' }, now), 'ahora');
  assert.equal(waitingLabel({ ready_at: '2026-12-22T11:48:00Z' }, now), 'hace 12 min');
  assert.equal(waitingLabel({ ready_at: '2026-12-22T09:00:00Z' }, now), 'hace 3 h');
  assert.equal(waitingLabel({ created_at: '2026-12-21T11:00:00Z' }, now), 'hace 1 día');
  assert.equal(waitingLabel({ created_at: '2026-12-10T11:00:00Z' }, now), 'hace 12 días');
  assert.equal(waitingLabel({}, now), '');
});

test('tiempo transcurrido desde una fecha', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  assert.equal(elapsedLabel('2026-12-22T11:52:00Z', now), 'hace 8 min');
  assert.equal(elapsedLabel(null, now), '');
});

test('entregas de la semana: 7 días, hoy al final', () => {
  const now = new Date(2026, 11, 22, 15, 0);
  const week = weekDeliveries([
    new Date(2026, 11, 22, 10).toISOString(),
    new Date(2026, 11, 22, 12).toISOString(),
    new Date(2026, 11, 16, 9).toISOString(),
    new Date(2026, 11, 10, 9).toISOString(),
    'basura',
  ], now);
  assert.equal(week.length, 7);
  assert.deepEqual(week.map(d => d.count), [1, 0, 0, 0, 0, 0, 2]);
  assert.equal(week[6].today, true);
  assert.equal(week[6].label, 'M');
});

test('número del pedido sin el canal', () => {
  assert.equal(orderNumberLabel({ order_number: 'online#0222' }), '#0222');
  assert.equal(orderNumberLabel({ order_number: 'wsp#1055' }), '#1055');
  assert.equal(orderNumberLabel({ order_number: '#0308' }), '#0308');
  assert.equal(orderNumberLabel({ order_number: 'ABC' }), 'ABC');
  assert.equal(orderNumberLabel({}), 'Pedido');
});
