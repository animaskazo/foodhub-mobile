import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isDiscountLive, discountAmountFor, resolveDiscount, couponEligibleTotal, discountLabel,
  validateDiscountForm, discountPayload, emptyDiscountForm,
} from '../lib/discounts.js';

const NOW = new Date('2026-12-28T15:00:00Z');
const live = (extra = {}) => ({ discount_active: true, discount_type: 'percentage', discount_value: 20, discount_channels: ['pos', 'online', 'whatsapp'], ...extra });

test('rige solo encendido, con valor, en fechas y en el canal', () => {
  assert.equal(isDiscountLive(live(), 'pos', NOW), true);
  assert.equal(isDiscountLive(live({ discount_active: false }), 'pos', NOW), false);
  assert.equal(isDiscountLive(live({ discount_value: 0 }), 'pos', NOW), false);
  assert.equal(isDiscountLive(live({ discount_type: null }), 'pos', NOW), false);
  assert.equal(isDiscountLive(live({ discount_channels: ['online'] }), 'pos', NOW), false);
  assert.equal(isDiscountLive(live({ discount_starts_at: '2026-12-29T00:00:00Z' }), 'pos', NOW), false);
  assert.equal(isDiscountLive(live({ discount_ends_at: '2026-12-28T15:00:00Z' }), 'pos', NOW), false, 'el fin es exclusivo');
  assert.equal(isDiscountLive(live({ discount_starts_at: '2026-12-28T15:00:00Z', discount_ends_at: '2026-12-31T00:00:00Z' }), 'pos', NOW), true);
});

test('monto: porcentaje redondeado y fijo sin bajar de 0', () => {
  assert.equal(discountAmountFor('percentage', 20, 12000), 2400);
  assert.equal(discountAmountFor('percentage', 15, 3990), 599); // 598,5 → 599
  assert.equal(discountAmountFor('percentage', 100, 5000), 5000);
  assert.equal(discountAmountFor('fixed', 1000, 5000), 1000);
  assert.equal(discountAmountFor('fixed', 8000, 5000), 5000);
  assert.equal(discountAmountFor('fixed', 1000, 0), 0);
});

test('manda el producto aunque la categoría rebaje más', () => {
  const r = resolveDiscount({ product: live({ discount_value: 10 }), categories: [live({ discount_value: 50 })], unitPrice: 10000, channel: 'pos', now: NOW });
  assert.deepEqual(r, { finalUnitPrice: 9000, discountAmount: 1000, source: 'product' });
});

test('sin descuento propio vigente usa la categoría que más rebaja', () => {
  const r = resolveDiscount({
    product: live({ discount_active: false }),
    categories: [live({ discount_type: 'fixed', discount_value: 1500 }), live({ discount_value: 20 }), live({ discount_value: 90, is_active: false })],
    unitPrice: 10000, channel: 'online', now: NOW,
  });
  assert.deepEqual(r, { finalUnitPrice: 8000, discountAmount: 2000, source: 'category' });
});

test('sin descuentos vigentes el precio no cambia', () => {
  assert.deepEqual(resolveDiscount({ product: {}, categories: [], unitPrice: 4500, channel: 'pos', now: NOW }),
    { finalUnitPrice: 4500, discountAmount: 0, source: null });
});

test('el cupón solo descuenta sobre líneas sin rebaja', () => {
  assert.equal(couponEligibleTotal([{ lineTotal: 8000, discountAmount: 2000 }, { lineTotal: 5000, discountAmount: 0 }, { total_price: 3000 }]), 8000);
  assert.equal(couponEligibleTotal([{ lineTotal: 8000, discountAmount: 2000 }]), 0);
});

test('etiqueta corta', () => {
  assert.equal(discountLabel(live()), '-20%');
  assert.equal(discountLabel(live({ discount_type: 'fixed', discount_value: 1500 })), '-$1.500');
  assert.equal(discountLabel({}), '');
});

test('validación del formulario', () => {
  assert.equal(validateDiscountForm(emptyDiscountForm()), '', 'apagado siempre es válido');
  const on = { ...emptyDiscountForm(), discount_active: true };
  assert.match(validateDiscountForm({ ...on, discount_value: '' }), /mayor a 0/);
  assert.match(validateDiscountForm({ ...on, discount_value: 120 }), /100/);
  assert.match(validateDiscountForm({ ...on, discount_value: 12.5 }), /entero/);
  assert.match(validateDiscountForm({ ...on, discount_value: 10, discount_channels: [] }), /canal/);
  assert.match(validateDiscountForm({ ...on, discount_value: 10, discount_starts_at: '2026-12-30', discount_ends_at: '2026-12-29' }), /posterior/);
  assert.equal(validateDiscountForm({ ...on, discount_type: 'fixed', discount_value: 1500 }), '');
});

test('payload para la base de datos', () => {
  assert.deepEqual(discountPayload({ discount_active: true, discount_type: 'fixed', discount_value: '1500', discount_channels: ['whatsapp', 'pos'], discount_ends_at: '2026-12-31T03:00:00Z' }), {
    discount_active: true, discount_type: 'fixed', discount_value: 1500, discount_starts_at: null,
    discount_ends_at: '2026-12-31T03:00:00.000Z', discount_channels: ['pos', 'whatsapp'],
  });
  const off = discountPayload({ discount_active: true, discount_value: '' });
  assert.equal(off.discount_active, false, 'sin valor no queda encendido (lo exige el check de la base)');
  assert.equal(off.discount_type, null);
});
