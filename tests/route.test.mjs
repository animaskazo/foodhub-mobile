import test from 'node:test';
import assert from 'node:assert/strict';
import { routeCamera, routeSummary } from '../lib/route.js';

test('resumen de la ruta en minutos y km', () => {
  assert.equal(routeSummary(4321, 720), '12 min · 4,3 km');
  assert.equal(routeSummary(850, 20), '1 min · 850 m');
  assert.equal(routeSummary(52000, 4500), '1 h 15 min · 52,0 km');
  assert.equal(routeSummary(null, null), '');
});

test('la cámara encuadra toda la ruta', () => {
  const camera = routeCamera([{ latitude: -33.42, longitude: -70.61 }, { latitude: -33.44, longitude: -70.65 }]);
  assert.deepEqual(camera.coordinates, { latitude: -33.43, longitude: -70.63 });
  assert.ok(camera.zoom > 10 && camera.zoom < 15, String(camera.zoom));
  assert.equal(routeCamera([]), null);
  // Dos puntos casi iguales: zoom acotado, no infinito.
  assert.ok(routeCamera([{ latitude: 1, longitude: 1 }, { latitude: 1, longitude: 1 }]).zoom <= 17);
});
