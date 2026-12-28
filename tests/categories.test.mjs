import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyCategoryForm, categoryFormOf, categoryPayload, validateCategoryForm, categoryFormChanged,
  nextSortOrder, sortCategories, categorySummary, CATEGORY_NAME_MAX,
} from '../lib/categories.js';

test('una categoría nueva parte con los tres canales encendidos', () => {
  assert.deepEqual(emptyCategoryForm(), { name: '', show_in_pos: true, show_online: true, show_in_whatsapp: true });
});

test('un canal sin valor cuenta como encendido (como la web)', () => {
  assert.deepEqual(categoryFormOf({ name: 'Bebidas', show_in_pos: null, show_online: false }),
    { name: 'Bebidas', show_in_pos: true, show_online: false, show_in_whatsapp: true });
});

test('el nombre se guarda sin espacios sobrantes', () => {
  assert.equal(categoryPayload({ name: '  Platos   de fondo ' }).name, 'Platos de fondo');
});

test('valida nombre vacío, largo y repetido', () => {
  const list = [{ id: 'a', name: 'Bebidas' }, { id: 'b', name: 'Postres' }];
  assert.match(validateCategoryForm({ name: '   ' }, list), /nombre/);
  assert.match(validateCategoryForm({ name: 'x'.repeat(CATEGORY_NAME_MAX + 1) }, list), /máximo/);
  assert.match(validateCategoryForm({ name: ' bebidas ' }, list), /Ya existe/);
  assert.equal(validateCategoryForm({ name: 'Bebidas' }, list, 'a'), '');
  assert.equal(validateCategoryForm({ name: 'Sándwiches' }, list), '');
});

test('detecta cambios en nombre o canales', () => {
  const initial = categoryFormOf({ name: 'Bebidas' });
  assert.equal(categoryFormChanged({ ...initial, name: 'Bebidas ' }, initial), false);
  assert.equal(categoryFormChanged({ ...initial, show_online: false }, initial), true);
});

test('las nuevas van al final del orden', () => {
  assert.equal(nextSortOrder([]), 0);
  assert.equal(nextSortOrder([{ sort_order: 2 }, { sort_order: 7 }, { sort_order: null }]), 8);
});

test('ordena por sort_order y luego por nombre', () => {
  const sorted = sortCategories([{ name: 'B', sort_order: 1 }, { name: 'A', sort_order: 1 }, { name: 'C', sort_order: 0 }]);
  assert.deepEqual(sorted.map(c => c.name), ['C', 'A', 'B']);
});

test('resumen con productos y canales', () => {
  assert.equal(categorySummary({ product_count: 1, show_online: false }), '1 producto · POS · WhatsApp');
  assert.equal(categorySummary({ product_count: 3, is_active: false }), 'Apagada · 3 productos');
  assert.equal(categorySummary({ product_count: 0, show_in_pos: false, show_online: false, show_in_whatsapp: false }), '0 productos · Sin canales');
});
