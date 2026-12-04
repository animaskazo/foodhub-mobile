import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../lib/orderChipPresentation.js', import.meta.url), 'utf8');
const { paymentChipPresentation, showsOrderDelay } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
test('Distingue pagos completos, pendientes y parciales sin ocultar reembolsos o pedidos sin cobro', () => {
  assert.deepEqual(paymentChipPresentation({ key: 'paid' }), { label: 'Pagado', tone: 'positive', check: true });
  assert.equal(paymentChipPresentation({ key: 'pending' }).tone, 'danger');
  assert.equal(paymentChipPresentation({ key: 'partial' }).label, 'Pago parcial');
  for (const key of ['refunded', 'free']) {
    const presentation = paymentChipPresentation({ key, label: key });
    assert.equal(presentation.label, key);
    assert.equal(presentation.check, false);
    assert.equal(presentation.tone, 'neutral');
  }
});
test('Una alerta de demora requiere tiempo excedido y un estado operativo vigente', () => {
  for (const status of ['pending', 'confirmed', 'preparing']) {
    assert.equal(showsOrderDelay({ status }, true), true);
    assert.equal(showsOrderDelay({ status }, false), false);
  }
  for (const status of ['ready', 'delivered', 'cancelled', 'refunded', 'scheduled']) assert.equal(showsOrderDelay({ status }, true), false);
});
