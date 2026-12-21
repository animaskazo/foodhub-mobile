import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReceiptReading, emptyExpenseDraft, expandRecurring, expensePayload, groupByMonth, matchCategory,
  monthSummary, monthWindow, shiftIsoDate, validateExpenseDraft,
} from '../lib/expenseData.js';

const rows = [
  { id: 'rent', amount: 500000, expense_date: '2026-10-31', is_recurring: true },
  { id: 'meat', amount: 80000, expense_date: '2026-12-03', is_recurring: false },
  { id: 'old', amount: 1000, expense_date: '2025-01-01', is_recurring: false },
  { id: 'ended', amount: 9000, expense_date: '2026-09-10', is_recurring: true, recurrence_end: '2026-10-15' },
];

test('monthWindow cubre los últimos meses hasta fin del mes actual', () => {
  assert.deepEqual(monthWindow(new Date(2026, 11, 21), 12), { from: '2026-01-01', to: '2026-12-31' });
  assert.deepEqual(monthWindow(new Date(2026, 1, 3), 2), { from: '2026-01-01', to: '2026-02-28' });
});

test('expandRecurring repite los fijos cada mes y ajusta al último día', () => {
  const out = expandRecurring(rows, '2026-10-01', '2026-12-31');
  const rent = out.filter(row => row.id === 'rent').map(row => row.expense_date);
  assert.deepEqual(rent, ['2026-12-31', '2026-11-30', '2026-10-31']);
  assert.equal(out.find(row => row.expense_date === '2026-11-30').virtual, true);
  assert.equal(out.find(row => row.expense_date === '2026-10-31').virtual, false);
  // La serie terminada no pasa de recurrence_end; lo fuera del rango no aparece.
  assert.deepEqual(out.filter(row => row.id === 'ended').map(row => row.expense_date), ['2026-10-10']);
  assert.equal(out.some(row => row.id === 'old'), false);
});

test('groupByMonth ordena por mes y separa fijos de variables', () => {
  const expanded = expandRecurring(rows, '2026-10-01', '2026-12-31');
  const all = groupByMonth(expanded);
  assert.deepEqual(all.map(month => month.key), ['2026-12', '2026-11', '2026-10']);
  assert.equal(all[0].label, 'Diciembre 2026');
  assert.equal(all[0].total, 580000);
  assert.equal(all[0].fixed, 500000);
  assert.equal(all[0].variable, 80000);
  assert.deepEqual(groupByMonth(expanded, 'variable').map(month => month.key), ['2026-12']);
  assert.equal(groupByMonth(expanded, 'fixed')[2].total, 509000);
});

test('monthSummary compara con el mes anterior', () => {
  const expanded = expandRecurring(rows, '2026-10-01', '2026-12-31');
  const summary = monthSummary(expanded, new Date(2026, 11, 21));
  assert.equal(summary.total, 580000);
  assert.equal(summary.previous, 500000);
  assert.ok(Math.abs(summary.change - 0.16) < 1e-9);
  assert.equal(summary.label, 'Diciembre 2026');
});

test('matchCategory busca sin tildes y cae en Otros', () => {
  const categories = [{ id: 1, name: 'Lácteos y huevos' }, { id: 2, name: 'Otros' }];
  assert.equal(matchCategory(categories, 'lacteos y huevos').id, 1);
  assert.equal(matchCategory(categories, 'Inexistente').id, 2);
  assert.equal(matchCategory([], 'x'), null);
});

test('applyReceiptReading completa sin pisar lo escrito', () => {
  const categories = [{ id: 'c1', name: 'Carnes y pollo' }, { id: 'c9', name: 'Otros' }];
  const base = { ...emptyExpenseDraft(new Date(2026, 11, 21)), description: 'Mío' };
  const next = applyReceiptReading(base, { amount: 12990, date: '2026-12-20', detail: 'Pollo', business_name: 'Líder', suggested_category: 'Carnes y pollo', suggested_type: 'variable' }, categories);
  assert.equal(next.amount, '12990');
  assert.equal(next.description, 'Mío');
  assert.equal(next.supplier, 'Líder');
  assert.equal(next.date, '2026-12-20');
  assert.equal(next.categoryId, 'c1');
  assert.equal(next.recurring, false);
  assert.equal(applyReceiptReading(base, { date: 'no', suggested_type: 'fijo' }, categories).date, '2026-12-21');
});

test('validateExpenseDraft y expensePayload', () => {
  const draft = { ...emptyExpenseDraft(new Date(2026, 11, 21)), amount: '15000', supplier: ' Copec ' };
  assert.equal(validateExpenseDraft({ ...draft, amount: '' }), 'Ingresa el monto del gasto.');
  assert.equal(validateExpenseDraft({ ...draft, supplier: '' }), 'Escribe una descripción o el proveedor.');
  assert.equal(validateExpenseDraft(draft), '');
  const payload = expensePayload({ ...draft, receiptUrl: 'https://x/receipts/a.jpg' });
  assert.equal(payload.amount, 15000);
  assert.equal(payload.supplier, 'Copec');
  assert.equal(payload.receipt_type, 'image');
  assert.equal(expensePayload(draft).receipt_type, null);
});

test('shiftIsoDate cruza meses', () => {
  assert.equal(shiftIsoDate('2026-12-01', -1), '2026-11-30');
  assert.equal(shiftIsoDate('2026-12-31', 1), '2027-01-01');
});
