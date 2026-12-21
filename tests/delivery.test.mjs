import test from 'node:test';
import assert from 'node:assert/strict';
import { canDeliver, deliveryPhotoPath, driverStep, isOwnDelivery, visibleToDriver } from '../lib/delivery.js';

test('solo el reparto propio cuenta para el repartidor', () => {
  assert.equal(isOwnDelivery({ delivery_type: 'delivery', delivery_provider: 'own' }), true);
  assert.equal(isOwnDelivery({ delivery_type: 'delivery', delivery_provider: null }), true);
  assert.equal(isOwnDelivery({ delivery_type: 'delivery', delivery_provider: 'uber_direct' }), false);
  assert.equal(isOwnDelivery({ delivery_type: 'delivery', uber_delivery_id: 'u1' }), false);
  assert.equal(isOwnDelivery({ delivery_type: 'pickup', order_type: 'online' }), false);
  assert.equal(isOwnDelivery({ order_type: 'table' }), false);
});

test('se puede entregar mientras el pedido no esté cerrado', () => {
  const order = status => ({ delivery_type: 'delivery', status });
  for (const status of ['pending', 'confirmed', 'preparing', 'ready', 'scheduled']) assert.equal(canDeliver(order(status)), true, status);
  for (const status of ['delivered', 'cancelled', 'refunded']) assert.equal(canDeliver(order(status)), false, status);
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
