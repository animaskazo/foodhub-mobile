import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeReport, topProducts, salesByHour, salesByDay, shiftRows, cashStatus } from '../lib/reportData.js';

const at = (day, hour) => new Date(2026, 11, day, hour, 10).toISOString();
const bounds = { previousStart: new Date(2026, 11, 1).toISOString(), start: new Date(2026, 11, 8).toISOString(), end: new Date(2026, 11, 15).toISOString() };
const orders = [
  { created_at: at(9, 13), total: 10000, status: 'delivered', delivery_type: 'pickup', payments: [{ method: 'cash', status: 'paid', amount: 10000 }],
    order_items: [{ product_name: 'Burger', quantity: 2, unit_price: 5000 }, { product_name: 'Queso', quantity: 1, unit_price: 500, parent_item_id: 'x' }] },
  { created_at: at(9, 13), total: 6000, status: 'ready', payments: [{ method: 'card', status: 'paid', amount: 6000 }],
    order_items: [{ product_name: 'Papas', quantity: 3, unit_price: 2000 }] },
  { created_at: at(10, 20), total: 4000, status: 'cancelled', order_items: [{ product_name: 'Burger', quantity: 9, unit_price: 5000 }] },
  { created_at: at(11, 20), total: 3000, status: 'delivered', order_items: [{ item_type: 'custom', product_name: 'Propina mesa', quantity: 1, unit_price: 3000 }] },
  { created_at: at(2, 12), total: 9500, status: 'delivered' },
];

test('Reportes: totales, comparación y cancelaciones', () => {
  const s = summarizeReport(orders, bounds);
  assert.equal(s.revenue, 19000);
  assert.equal(s.count, 3);
  assert.equal(s.previous, 9500);
  assert.equal(Math.round(s.change * 100), 100);
  assert.equal(s.cancelled, 1);
  assert.equal(s.cancelRate, 0.25);
});

test('Reportes: más vendidos sin componentes de combo ni cancelados', () => {
  assert.deepEqual(topProducts(orders).map(p => [p.name, p.qty, p.revenue]), [['Papas', 3, 6000], ['Burger', 2, 10000], ['Montos libres', 1, 3000], ['Sin nombre', 0, 0]].slice(0, 3));
});

test('Reportes: hora pico y franja con actividad', () => {
  const { hours, peak } = salesByHour(orders);
  assert.equal(peak.hour, 13);
  assert.equal(peak.count, 2);
  assert.equal(hours[0].hour, 11);
  assert.equal(hours[hours.length - 1].hour, 21);
});

test('Reportes: ventas por día y por semana', () => {
  const daily = salesByDay(orders, { start: '2026-12-08', end: '2026-12-14' });
  assert.equal(daily.buckets.length, 7);
  assert.equal(daily.weekly, false);
  assert.equal(daily.best.key, '2026-12-09');
  const weekly = salesByDay(orders, { start: '2026-11-01', end: '2026-12-14' });
  assert.equal(weekly.weekly, true);
  assert.equal(weekly.buckets.reduce((s, b) => s + b.revenue, 0), 28500);
});

test('Reportes: turnos de caja y cuadre', () => {
  const rows = shiftRows([
    { id: 's1', start_time: at(9, 9), end_time: at(9, 23), status: 'closed', starting_balance: 20000, reported_balance: 29000 },
    { id: 's2', start_time: at(11, 9), end_time: null, status: 'open', starting_balance: 0 },
  ], orders);
  assert.equal(rows[0].expectedCash, 30000);
  assert.equal(rows[0].diff, -1000);
  assert.equal(rows[0].total, 16000);
  assert.equal(rows[1].open, true);
  assert.equal(rows[1].diff, null);
  assert.equal(cashStatus(-1000).label, 'Faltante');
  assert.equal(cashStatus(0.4).label, 'Cuadrada');
  assert.equal(cashStatus(null).label, 'Sin cuadre');
});

import { splitPeriod, previousLabel, onlineConversion, kitchenTime, deliveryTime, cancellations, lowStockItems } from '../lib/reportData.js';
import { classifyOrderChannel } from '../lib/orderChannel.js';

test('Reportes: separa período actual y anterior', () => {
  const { current, previous } = splitPeriod(orders, bounds);
  assert.equal(current.length, 4);
  assert.equal(previous.length, 1);
  assert.equal(previousLabel({ days: 7 }), 'vs semana anterior');
  assert.equal(previousLabel({ days: 1 }), 'vs ayer');
  assert.equal(previousLabel({ start: '2026-12-01', end: '2026-12-09' }), 'vs período anterior');
});

test('Ventas: conversión de la tienda online', () => {
  const list = [
    { order_type: 'online', status: 'delivered' }, { order_type: 'online', status: 'cancelled' },
    { order_type: 'online', status: 'ready' }, { order_type: 'pos', status: 'delivered' },
  ];
  assert.deepEqual(onlineConversion(list, 50), { online: 2, visits: 50, rate: 0.04 });
  assert.equal(onlineConversion(list, 0).rate, null);
});

test('Operación: tiempos en cocina y delivery descartan nulos y más de 3 h', () => {
  const t = (h, m) => new Date(2026, 11, 9, h, m).toISOString();
  const list = [
    { confirmed_at: t(12, 0), ready_at: t(12, 10), delivered_at: t(12, 40), delivery_type: 'delivery' },
    { confirmed_at: t(13, 0), ready_at: t(13, 20), delivered_at: t(13, 30), delivery_type: 'pickup' },
    { confirmed_at: t(9, 0), ready_at: t(13, 0) },
    { confirmed_at: null, ready_at: t(14, 0) },
    { confirmed_at: t(15, 0), ready_at: t(14, 0) },
  ];
  assert.deepEqual(kitchenTime(list), { minutes: 15, count: 2 });
  assert.deepEqual(deliveryTime(list, classifyOrderChannel), { minutes: 30, count: 1 });
  assert.equal(kitchenTime([]), null);
});

test('Operación: cancelaciones agrupadas por motivo', () => {
  const result = cancellations([
    { status: 'cancelled', cancellation_reason: 'Sin stock' }, { status: 'cancelled', cancellation_reason: ' Sin stock ' },
    { status: 'cancelled', cancellation_reason: null }, { status: 'delivered' },
  ]);
  assert.equal(result.count, 3);
  assert.equal(result.rate, 0.75);
  assert.deepEqual(result.reasons, [{ reason: 'Sin stock', count: 2 }, { reason: 'Sin motivo', count: 1 }]);
});

test('Operación: stock bajo, sin stock en rojo', () => {
  const items = lowStockItems([
    { id: 1, name: 'Pan', stock_quantity: 12, low_stock_threshold: 20, unit: 'unit' },
    { id: 2, name: 'Palta', stock_quantity: 0, low_stock_threshold: 3, unit: 'kg' },
    { id: 3, name: 'Queso', stock_quantity: 10, low_stock_threshold: 5 },
    { id: 4, name: 'Sal', stock_quantity: 0, low_stock_threshold: null },
    { id: 5, name: 'Viejo', stock_quantity: 0, low_stock_threshold: 1, is_active: false },
  ]);
  assert.deepEqual(items.map(item => [item.name, item.tone]), [['Palta', 'danger'], ['Pan', 'warning']]);
});
