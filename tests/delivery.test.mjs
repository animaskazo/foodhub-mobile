import test from 'node:test';
import assert from 'node:assert/strict';
import { canDeliver, deliveryPhotoPath, isOwnDelivery, mayHaveDeliveryPhoto } from '../lib/delivery.js';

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
  assert.equal(mayHaveDeliveryPhoto({ delivery_type: 'delivery', status: 'delivered' }), true);
  assert.equal(mayHaveDeliveryPhoto({ delivery_type: 'delivery', status: 'ready' }), false);
});
