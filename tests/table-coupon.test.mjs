import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
// splitDiscount es pura; se extrae del módulo para probarla sin Supabase.
const source = await readFile(new URL('../lib/pos.js', import.meta.url), 'utf8');
const body = source.slice(source.indexOf('export function splitDiscount'), source.indexOf('// Cobra la cuenta de una mesa'));
const { splitDiscount } = await import(`data:text/javascript;base64,${Buffer.from(body).toString('base64')}`);

test('El descuento de la cuenta se reparte del primer pedido al último, sin negativos', () => {
  const out = splitDiscount([{ id: 'a', total: 3000 }, { id: 'b', total: 5000 }], 4000);
  assert.deepEqual(out.map(o => [o.id, o.discount, o.total]), [['a', 3000, 0], ['b', 1000, 4000]]);
  assert.equal(out.reduce((s, o) => s + o.total, 0), 4000);
});

test('Sin cupón no cambia nada y un descuento mayor que la cuenta la deja en cero', () => {
  assert.deepEqual(splitDiscount([{ id: 'a', total: 2500 }], 0).map(o => o.total), [2500]);
  assert.deepEqual(splitDiscount([{ id: 'a', total: 2500 }, { id: 'b', total: 500 }], 9999).map(o => o.total), [0, 0]);
});
