import test from 'node:test';
import assert from 'node:assert/strict';
import { countActive, emptyStateFor, daySummaryText } from '../lib/emptyStates.js';

const orders = [
  { status: 'pending' }, { status: 'preparing' }, { status: 'preparing' },
  { status: 'ready' }, { status: 'ready' }, { status: 'ready' }, { status: 'delivered' }, { status: 'cancelled' },
];

test('cuenta solo pedidos activos por columna', () => {
  assert.deepEqual(countActive(orders), { received: 1, preparing: 2, ready: 3 });
  assert.deepEqual(countActive(orders, o => o.status !== 'ready'), { received: 1, preparing: 2, ready: 0 });
});

test('columna vacía con pedidos en otras: atajos', () => {
  const s = emptyStateFor('received', { received: 0, preparing: 2, ready: 3 });
  assert.equal(s.title, 'Nada por aceptar');
  assert.deepEqual(s.shortcuts, [{ tab: 'preparing', label: '2 en preparación' }, { tab: 'ready', label: '3 listos' }]);
  assert.deepEqual(emptyStateFor('preparing', { received: 1, preparing: 0, ready: 1 }).shortcuts.map(x => x.label), ['1 por aceptar', '1 listo']);
});

test('todo vacío: aviso de sonido', () => {
  const s = emptyStateFor('ready', { received: 0, preparing: 0, ready: 0 });
  assert.equal(s.title, 'Nada por entregar');
  assert.equal(s.shortcuts.length, 0);
  assert.match(s.text, /sonido/);
});

test('búsqueda o filtro: sin resultados', () => {
  assert.equal(emptyStateFor('received', {}, { query: '4821' }).text, 'No hay pedidos que coincidan con “4821”.');
  assert.equal(emptyStateFor('received', {}, { filtered: true }).clearFilters, true);
});

test('resumen del día', () => {
  assert.equal(daySummaryText({ orders: 1, revenue: 5 }, n => `$${n}`), 'Hoy: 1 pedido · $5');
});
