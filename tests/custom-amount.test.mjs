import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../lib/customAmount.js';

test('Monto libre: línea sin producto, con descripción opcional', () => {
  const plain = m.makeCustomLine({ amount: 2500.4 });
  assert.equal(plain.type, 'custom'); assert.equal(plain.productId, null);
  assert.equal(plain.name, m.CUSTOM_AMOUNT_NAME); assert.equal(plain.price, 2500); assert.equal(plain.qty, 1);
  assert.equal(plain.key, plain.id); assert.ok(m.isCustomLine(plain));
  const named = m.makeCustomLine({ amount: 900, description: '  Bolsa extra  ' });
  assert.equal(named.name, 'Bolsa extra');
  assert.notEqual(m.makeCustomLine({ amount: 1 }).key, m.makeCustomLine({ amount: 1 }).key);
  const edited = m.makeCustomLine({ amount: 1200, description: '', qty: 2, key: plain.key });
  assert.equal(edited.key, plain.key); assert.equal(edited.qty, 2);
});

test('order_items: monto libre sin product_id y fuera de cocina; producto con su id real', () => {
  assert.deepEqual(m.orderItemTypeFields(m.makeCustomLine({ amount: 100 })), { product_id: null, item_type: 'custom', status: 'ready' });
  assert.deepEqual(m.orderItemTypeFields({ id: 'p1|v1|e1', productId: 'p1' }), { product_id: 'p1' });
  assert.deepEqual(m.orderItemTypeFields({ id: 'p2|v1' }), { product_id: 'p2' });
  assert.equal(m.onlyCustomLines([m.makeCustomLine({ amount: 1 })]), true);
  assert.equal(m.onlyCustomLines([m.makeCustomLine({ amount: 1 }), { id: 'p1' }]), false);
  assert.equal(m.onlyCustomLines([]), false);
});

test('Cuenta de mesa: los montos libres guardados vuelven como enviados', () => {
  const line = m.customLineFromOrderItem({ id: 'oi1', product_name: 'Descorche', unit_price: '3000.00', quantity: 2 }, 'o1');
  assert.equal(line.key, 'saved-oi1'); assert.equal(line.price, 3000); assert.equal(line.qty, 2);
  assert.equal(line.savedQty, 2); assert.equal(line.orderId, 'o1'); assert.ok(m.isCustomLine(line));
});

test('Teclado: sin ceros a la izquierda, tope de dígitos y borrar', () => {
  assert.equal(m.appendAmountKey('', '0'), ''); assert.equal(m.appendAmountKey('', '00'), '');
  assert.equal(m.appendAmountKey('5', '00'), '500'); assert.equal(m.appendAmountKey('500', 'back'), '50');
  assert.equal(m.appendAmountKey('12345678', '9'), '12345678');
  assert.equal(m.allowsCustomAmount({}), true); assert.equal(m.allowsCustomAmount(null), true);
  assert.equal(m.allowsCustomAmount({ allow_custom_amount: false }), false);
});
