import test from 'node:test';
import assert from 'node:assert/strict';
import { seriesPoints, smoothPath } from '../lib/chart.js';

test('puntos de la serie: el máximo arriba y el cero abajo', () => {
  const points = seriesPoints([0, 5, 10], 200, 100, { top: 10, bottom: 10 });
  assert.deepEqual(points.map(p => p.x), [0, 100, 200]);
  assert.deepEqual(points.map(p => p.y), [90, 50, 10]);
});

test('serie vacía o todo en cero', () => {
  assert.deepEqual(seriesPoints([], 200, 100), []);
  assert.deepEqual(seriesPoints([0, 0], 100, 50).map(p => p.y), [50, 50]);
});

test('curva suave pasa por el primer y el último punto', () => {
  const d = smoothPath([{ x: 0, y: 10 }, { x: 50, y: 0 }, { x: 100, y: 20 }]);
  assert.ok(d.startsWith('M0,10'));
  assert.ok(d.endsWith('100,20'));
  assert.equal(smoothPath([{ x: 0, y: 0 }]), '');
});
