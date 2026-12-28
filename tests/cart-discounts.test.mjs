import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCartLine, addCartLine, lineDiscountColumns, couponBaseOf, posProductPrice } from '../lib/cart.js';

const NOW = new Date('2026-12-28T15:00:00Z');
const pct = (value, extra = {}) => ({ discount_active: true, discount_type: 'percentage', discount_value: value, discount_channels: ['pos', 'online', 'whatsapp'], ...extra });

test('el descuento del POS va sobre el precio con variantes; los extras se cobran completos', () => {
  const product = { id: 'p', name: 'Pizza', price: 10000, discount: pct(20) };
  const line = makeCartLine(product, 2, { variants: [{ groupId: 'g', optionId: 'o', optionName: 'Familiar', price: 2000 }], extras: [{ id: 'e', name: 'Queso', price: 1000 }] }, NOW);
  assert.equal(line.listPrice, 13000);
  assert.equal(line.discountUnit, 2400);
  assert.equal(line.price, 10600);
  assert.deepEqual(lineDiscountColumns(line), { original_unit_price: 13000, discount_amount: 4800, discount_source: 'product' });
});

test('solo canal POS: un descuento solo online no aplica', () => {
  const line = makeCartLine({ id: 'p', price: 5000, discount: pct(50, { discount_channels: ['online'] }) }, 1, null, NOW);
  assert.equal(line.price, 5000);
  assert.deepEqual(lineDiscountColumns(line), { original_unit_price: null, discount_amount: 0, discount_source: null });
});

test('usa la categoría si el producto no tiene descuento propio', () => {
  const line = makeCartLine({ id: 'p', price: 8000, discountCategories: [pct(25, { is_active: true })] }, 1, null, NOW);
  assert.equal(line.price, 6000);
  assert.equal(line.discountSource, 'category');
});

test('el cupón solo cuenta lo que va a precio normal', () => {
  let cart = addCartLine({}, { id: 'a', price: 10000, discount: pct(10) }, 2);
  cart = addCartLine(cart, { id: 'b', price: 3000 }, 1);
  assert.equal(couponBaseOf(Object.values(cart)), 3000);
});

test('precio de catálogo para la tarjeta', () => {
  assert.deepEqual(posProductPrice({ price: 4990, discount: pct(10) }, NOW), { price: 4491, originalPrice: 4990 });
  assert.deepEqual(posProductPrice({ price: 4990 }, NOW), { price: 4990, originalPrice: null });
});
