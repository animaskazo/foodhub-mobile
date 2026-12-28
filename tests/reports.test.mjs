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

import { expandRecurringExpenses, periodExpenses, summarizeExpenses, profitOf, discountsOf, productMargins } from '../lib/reportData.js';

const expenseRows = [
  { id: 'rent', amount: 310000, expense_date: '2026-10-05', is_recurring: true, category_id: 'c1', expense_categories: { name: 'Arriendo' } },
  { id: 'food', amount: 9000, expense_date: '2026-12-10', is_recurring: false, category_id: 'c2', expense_categories: { name: 'Insumos' } },
  { id: 'old', amount: 5000, expense_date: '2026-11-30', is_recurring: false, category_id: 'c2', expense_categories: { name: 'Insumos' } },
  { id: 'gas', amount: 31000, expense_date: '2026-12-01', is_recurring: true, recurrence_end: '2026-12-08', category_id: 'c3' },
];

test('Ganancia: gastos recurrentes como la web (una instancia por mes)', () => {
  const rows = expandRecurringExpenses(expenseRows, '2026-12-01', '2026-12-31');
  assert.deepEqual(rows.map(row => [row.id, row.expense_date]).sort(), [['food', '2026-12-10'], ['gas', '2026-12-01'], ['rent', '2026-12-05']]);
});

test('Ganancia: prorratea los recurrentes por los días del período', () => {
  const week = periodExpenses(expenseRows, { start: '2026-12-08', end: '2026-12-14' });
  assert.deepEqual(week.map(row => [row.id, Math.round(row.amount)]), [['rent', 70000], ['food', 9000], ['gas', 1000]]);
  // Un mes completo cuenta el monto entero.
  const month = periodExpenses(expenseRows, { start: '2026-12-01', end: '2026-12-31' });
  assert.equal(Math.round(month.find(row => row.id === 'rent').amount), 310000);
  // Un período que cruza meses suma la parte de cada mes.
  const cross = periodExpenses([expenseRows[0]], { start: '2026-11-25', end: '2026-12-04' });
  assert.deepEqual(cross.map(row => [row._month, Math.round(row.amount)]), [['2026-11', 62000], ['2026-12', 40000]]);
  // Antes de que parta la serie no cuenta.
  assert.equal(periodExpenses([expenseRows[0]], { start: '2026-09-01', end: '2026-09-30' }).length, 0);
});

test('Ganancia: resumen de gastos, ganancia y descuentos', () => {
  const summary = summarizeExpenses(periodExpenses(expenseRows, { start: '2026-12-08', end: '2026-12-14' }));
  assert.equal(Math.round(summary.fixed), 71000);
  assert.equal(summary.variable, 9000);
  assert.equal(summary.byCategory[0].name, 'Arriendo');
  assert.equal(summary.byCategory[2].name, 'Sin categoría');
  assert.deepEqual(profitOf(100000, 60000), { profit: 40000, margin: 0.4 });
  assert.equal(profitOf(0, 1000).margin, null);
  const discounts = discountsOf([
    { status: 'delivered', discount_amount: 500, order_items: [{ product_name: 'Pizza', quantity: 1, discount_amount: 2000 }] },
    { status: 'cancelled', discount_amount: 900, order_items: [{ product_name: 'Pizza', quantity: 1, discount_amount: 2000 }] },
    { status: 'ready' },
  ]);
  assert.equal(discounts.total, 2500);
  assert.equal(discounts.coupons, 500);
  assert.equal(discounts.products, 2000);
});

test('Ganancia: margen vs popularidad y cobertura de costos', () => {
  const item = (id, name, qty, price) => ({ product_id: id, product_name: name, quantity: qty, unit_price: price });
  const list = [{ status: 'delivered', order_items: [
    item('a', 'Burger', 10, 5000), item('b', 'Nuggets', 12, 4000), item('c', 'Papas', 2, 3000),
    item('d', 'Ensalada', 1, 4000), item('e', 'Sin costo', 1, 1000), { product_id: 'x', quantity: 1, unit_price: 900, parent_item_id: 'p' },
  ] }];
  const result = productMargins(list, [
    { id: 'a', cost_price: 2000 }, { id: 'b', cost_price: 3000 }, { id: 'c', cost_price: 600 }, { id: 'd', cost_price: 3500 }, { id: 'e', cost_price: 0 },
  ]);
  assert.equal(result.missing, 1);
  assert.equal(Math.round(result.coverage * 100), 99);
  assert.deepEqual(result.groups.stars.map(p => p.name), ['Burger']);
  assert.deepEqual(result.groups.raise.map(p => p.name), ['Nuggets']);
  assert.deepEqual(result.groups.promote.map(p => p.name), ['Papas']);
  assert.deepEqual(result.groups.review.map(p => p.name), ['Ensalada']);
  assert.equal(result.topProfit[0].name, 'Burger');
});

import { normalizePhone, customerIdentity, abbreviateName, daysAgoPhrase, customerStats, reviewSummary } from '../lib/reportData.js';

test('Clientes: identidad por customer_id o teléfono normalizado', () => {
  assert.equal(normalizePhone('+56 9 8765 4321'), '987654321');
  assert.equal(normalizePhone('9 8765 4321'), '987654321');
  assert.equal(normalizePhone('123'), '');
  assert.equal(customerIdentity({ customer_id: 'u1', customer_phone: '+56987654321' }), 'id:u1');
  assert.equal(customerIdentity({ customer_phone: '+56 9 8765 4321' }), 'tel:987654321');
  assert.equal(customerIdentity({ customer_name: 'Mesón' }), null);
  assert.equal(abbreviateName('camila rojas pérez'), 'Camila R.');
  assert.equal(abbreviateName('Diego'), 'Diego');
  assert.equal(abbreviateName(''), 'Cliente');
  const now = new Date(2026, 11, 14, 10);
  assert.equal(daysAgoPhrase(new Date(2026, 11, 14, 1).toISOString(), now), 'hoy');
  assert.equal(daysAgoPhrase(new Date(2026, 11, 13, 23).toISOString(), now), 'ayer');
  assert.equal(daysAgoPhrase(new Date(2026, 11, 9, 12).toISOString(), now), 'hace 5 días');
});

test('Clientes: únicos, vuelven, nuevos vs recurrentes y cobertura', () => {
  const start = new Date(2026, 11, 8).toISOString();
  const o = (key, total, day, extra = {}) => ({ status: 'delivered', total, created_at: new Date(2026, 11, day, 13).toISOString(), ...key, ...extra });
  const list = [
    o({ customer_id: 'a', customer_name: 'Camila Rojas' }, 10000, 9), o({ customer_id: 'a' }, 20000, 11),
    o({ customer_phone: '+56 9 1111 2222', customer_name: 'Diego Paz' }, 5000, 10),
    o({ customer_phone: '911112222' }, 5000, 12),
    o({ customer_phone: '933334444', customer_name: 'Vale' }, 8000, 12),
    o({ customer_id: 'z' }, 7000, 12),
    o({}, 9000, 12), o({ customer_id: 'x' }, 9000, 12, { status: 'cancelled' }),
  ];
  const stats = customerStats(list, [{ customer_id: 'z', created_at: new Date(2026, 10, 2).toISOString(), status: 'delivered' }], start);
  assert.equal(stats.unique, 4);
  assert.equal(Math.round(stats.coverage * 100), 86);
  assert.equal(stats.returningRate, 0.75);
  assert.equal(stats.fresh.count, 1);
  assert.equal(stats.returning.count, 3);
  assert.equal(Math.round(stats.returning.share * 100), 85);
  assert.equal(stats.averageSpend, 13750);
  assert.deepEqual(stats.top.map(row => [row.name, row.orders, row.total]), [['Camila Rojas', 2, 30000], ['Diego Paz', 2, 10000], ['Vale', 1, 8000]]);
});

test('Clientes: resumen de reseñas y la última mala', () => {
  const summary = reviewSummary([
    { rating: 5, submitted_at: '2026-12-10' }, { rating: 4, submitted_at: '2026-12-11' },
    { rating: 2, comment: 'Llegó fría', submitted_at: '2026-12-12', order_number: '0412' },
    { rating: 1, comment: 'Vieja', submitted_at: '2026-12-09' }, { rating: 9 },
  ]);
  assert.equal(summary.total, 4);
  assert.equal(summary.average, 3);
  assert.deepEqual(summary.distribution.map(row => row.count), [1, 1, 0, 1, 1]);
  assert.equal(summary.low.comment, 'Llegó fría');
  assert.equal(reviewSummary([]).average, null);
});
