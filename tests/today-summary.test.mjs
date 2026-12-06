import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../lib/todaySummary.js', import.meta.url), 'utf8');
const { summarizeToday, channelOf, emptyDay } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const o = (id, total, status, extra = {}) => ({ id, order_number: id, total, status, created_at: `2026-12-06T1${id}:00:00`, ...extra });

test('Suma pedidos del día sin anulados ni reembolsados', () => {
  const s = summarizeToday([o('1', 10000, 'ready'), o('2', 5000, 'cancelled'), o('3', 2500, 'pending'), o('4', 800, 'refunded')], { now: new Date('2026-12-06T15:00:00') });
  assert.equal(s.orders, 2);
  assert.equal(s.revenue, 12500);
  assert.equal(s.day, '2026-12-06');
});

test('Canales: online/whatsapp, delivery, local (mesa) y retiro', () => {
  assert.equal(channelOf({ order_type: 'online', delivery_type: 'delivery' }), 'Online');
  assert.equal(channelOf({ order_type: 'whatsapp' }), 'Online');
  assert.equal(channelOf({ order_type: 'pickup', delivery_type: 'delivery' }), 'Delivery');
  assert.equal(channelOf({ order_type: 'table', delivery_type: 'local' }), 'Local');
  assert.equal(channelOf({ order_type: 'pickup', delivery_type: 'pickup' }), 'Retiro');
});

test('Canales ordenados por venta y últimos 4 pedidos, del más nuevo', () => {
  const orders = [1, 2, 3, 4, 5].map(i => o(String(i), i * 1000, 'confirmed', { order_type: i % 2 ? 'table' : 'pickup', delivery_type: i % 2 ? 'local' : 'pickup' }));
  const s = summarizeToday(orders);
  assert.deepEqual(s.channels.map(c => [c.label, c.orders, c.revenue]), [['Local', 3, 9000], ['Retiro', 2, 6000]]);
  assert.deepEqual(s.recent.map(r => r.number), ['5', '4', '3', '2']);
});

test('El día nuevo parte en cero', () => {
  const s = emptyDay({ revenue: 9, orders: 2, business: 'X', channels: [{}], recent: [{}] }, new Date('2026-12-07T00:00:00'));
  assert.deepEqual([s.day, s.revenue, s.orders, s.channels.length, s.recent.length, s.business], ['2026-12-07', 0, 0, 0, 0, 'X']);
});
