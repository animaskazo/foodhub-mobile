import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../lib/orderChanges.js', import.meta.url), 'utf8');
const { diffOrders, mergeKeepingOlder } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const o = (id, status, created_at = '2026-12-05T12:00:00Z', order_type = 'pickup') => ({ id, status, created_at, order_type });

test('Detecta pedidos nuevos, cambios de estado y quitados', () => {
  const before = [o('a', 'pending'), o('b', 'preparing'), o('c', 'ready')];
  const next = [o('a', 'pending'), o('b', 'ready'), o('d', 'pending', undefined, 'online')];
  const diff = diffOrders(before, next);
  assert.deepEqual(diff.added.map(x => x.id), ['d']);
  assert.deepEqual(diff.updated.map(x => x.id), ['b']);
  assert.deepEqual(diff.removed, ['c']);
  assert.equal(diff.changed, true);
});

test('Sin cambios reales (eco del propio cambio) no anima', () => {
  const list = [o('a', 'ready'), o('b', 'pending')];
  assert.equal(diffOrders(list, list.map(x => ({ ...x, total: 10 }))).changed, false);
});

test('La recarga conserva el historial antiguo cargado con "Cargar más"', () => {
  const current = [o('new', 'ready', '2026-12-05T10:00:00Z'), o('old', 'delivered', '2026-11-01T10:00:00Z')];
  const next = [o('new', 'ready', '2026-12-05T10:00:00Z'), o('fresh', 'pending', '2026-12-05T11:00:00Z')];
  const merged = mergeKeepingOlder(current, next, '2026-12-01T00:00:00Z');
  assert.deepEqual(merged.map(x => x.id).sort(), ['fresh', 'new', 'old']);
  assert.equal(mergeKeepingOlder(current, next, null), next);
});
