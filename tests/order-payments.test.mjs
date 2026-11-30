import { Buffer } from 'node:buffer';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
let serial = 0;
const source = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const moduleFrom = code => import(`data:text/javascript;base64,${Buffer.from(code + `\n// payment-test-${++serial}`).toString('base64')}`);
const helpers = await moduleFrom(source('lib/manualPayment.js'));
const order = { id: 'c56a4180-65aa-42ec-a945-5fd21dec0538', status: 'confirmed', total: 100, payments: [] };

test('Registro manual cobra únicamente el saldo y conserva pagos ya recibidos', () => {
  const pending = { id: 'p1', status: 'pending', method: 'cash', amount: 60 };
  const reviewed = { ...order, payments: [{ id: 'p0', status: 'paid', method: 'card', amount: 40 }, pending] };
  assert.deepEqual(helpers.manualPaymentPlan(reviewed, 'transfer'), { method: 'transfer', amount: 60, paid: 40, pending });
  assert.equal(helpers.manualPaymentPlan(order).amount, 100);
  assert.equal(helpers.paymentSnapshot(reviewed), helpers.paymentSnapshot({ ...reviewed, payments: [...reviewed.payments].reverse() }));
});

test('Bloquea duplicados, importes inválidos y situaciones que necesitan conciliación', () => {
  for (const reviewed of [
    { ...order, total: 0 }, { ...order, total: 'incorrecto' }, { ...order, status: 'cancelled' }, { ...order, status: 'refunded' },
    { ...order, payments: [{status:'paid',amount:100}] }, { ...order, payments: [{status:'paid',amount:-1}] },
    { ...order, payments: [{status:'partial',amount:40}] }, { ...order, payments: [{status:'refunded',amount:40}] },
    { ...order, payments: [{status:'pending',method:'cash',amount:100},{status:'pending',method:'transfer',amount:100}] },
    { ...order, payments: [{status:'pending',method:'online_gateway',amount:100}] },
  ]) assert.throws(() => helpers.manualPaymentPlan(reviewed));
  assert.throws(() => helpers.manualPaymentPlan(order, 'inventado'));
});

async function repository(current, { conflict = false, denied = false } = {}) {
  const calls = []; let invalidated = 0;
  const fake = {
    ...helpers,
    getMyStore: async () => ({ branchIds: ['branch'] }),
    invalidateOrdersCache: async () => { invalidated++; },
    supabase: { from(table) {
      const call = { table, filters: [] }; calls.push(call);
      const q = {
        select() { return q; },
        eq(key,value) { call.filters.push([key,value]); return q; },
        in(key,value) { call.filters.push([key,value]); return q; },
        update(patch) { call.patch = patch; return q; },
        insert(patch) { call.insert = patch; return q; },
        async single() {
          if (table === 'orders') return denied ? { error: new Error('access') } : { data: current };
          return conflict ? { error: new Error('conflict') } : { data: { id: current.payments.find(p=>p.status==='pending')?.id || current.id, ...(call.patch || call.insert) } };
        },
      };
      return q;
    } },
  };
  globalThis.foodhubPaymentTest = fake;
  const stripped = source('lib/orderPayments.js').replace(/^import[^\n]+\n/gm, '');
  const repo = await moduleFrom('const {supabase,getMyStore,invalidateOrdersCache,manualPaymentPlan,paymentSnapshot}=globalThis.foodhubPaymentTest;\n'+stripped);
  return { repo, calls, get invalidated() { return invalidated; } };
}

test('Guarda condicionalmente el pago pendiente sin escribir el estado del pedido', async () => {
  const reviewed = { ...order, payments: [{id:'p0',status:'paid',method:'cash',amount:40},{id:'p1',status:'pending',method:'cash',amount:60}] };
  const context = await repository(reviewed);
  const result = await context.repo.recordOrderPayment(reviewed, 'card');
  assert.equal(context.calls[0].table, 'orders');
  assert.deepEqual(context.calls[0].filters, [['id',order.id],['branch_id',['branch']]]);
  const write = context.calls[1];
  assert.equal(write.table, 'payments'); assert.equal(write.patch.amount, 60); assert.equal(write.patch.method, 'card'); assert.equal(write.patch.status, 'paid'); assert.ok(write.patch.paid_at);
  assert.deepEqual(write.filters, [['id','p1'],['order_id',order.id],['status','pending'],['method','cash'],['amount',60]]);
  assert.equal(result.payments.length, 2); assert.equal(result.payments[0].id, 'p0');
  assert.equal('status' in result, false); assert.equal(context.invalidated, 1);
});

test('El pago sin registro pendiente usa una identidad estable para evitar inserciones repetidas', async () => {
  const context = await repository(order);
  const result = await context.repo.recordOrderPayment(order,'transfer');
  assert.equal(context.calls[1].insert.id,order.id);
  assert.equal(context.calls[1].insert.order_id,order.id);
  assert.equal(result.payments[0].amount,100); assert.equal(context.invalidated,1);
});

test('Permisos, cambios concurrentes y escrituras sin confirmar no reportan éxito', async () => {
  const changed = await repository({...order,total:120});
  await assert.rejects(changed.repo.recordOrderPayment(order,'cash'),/cambiaron/);
  assert.equal(changed.calls.length,1); assert.equal(changed.invalidated,0);
  const denied = await repository(order,{denied:true});
  await assert.rejects(denied.repo.recordOrderPayment(order,'cash'),/consultar/);
  assert.equal(denied.calls.length,1);
  const conflict = await repository(order,{conflict:true});
  await assert.rejects(conflict.repo.recordOrderPayment(order,'cash'),/revisa los pagos/);
  assert.equal(conflict.invalidated,0);
  const paid = await repository({...order,payments:[{id:'p',status:'paid',amount:100,method:'cash'}]});
  await assert.rejects(paid.repo.recordOrderPayment({...order,payments:[{id:'p',status:'paid',amount:100,method:'cash'}]},'cash'),/ya está pagado/);
  assert.equal(paid.calls.length,1);
});
