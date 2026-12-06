import { Buffer } from 'node:buffer';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let serial = 0;
const source = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const moduleFrom = code => import(`data:text/javascript;base64,${Buffer.from(code + `\n// test-${++serial}`).toString('base64')}`);
const experience = await moduleFrom(source('lib/orderExperience.js'));
const whatsapp = await moduleFrom(source('lib/whatsapp.js'));

const at = '2026-11-28T15:00:00.000Z';
const order = { id: 'order-1', status: 'confirmed', created_at: at, total: 100, payments: [] };

test('En curso incluye todos los estados operativos y ordena por antigüedad dentro de cada grupo', () => {
  const rows = [
    { ...order, id: 'new', status: 'pending', created_at: '2026-11-28T16:00:00Z' },
    { ...order, id: 'old', status: 'pending', created_at: '2025-01-01T15:00:00Z' },
    { ...order, id: 'ready', status: 'ready' },
    { ...order, id: 'delivered', status: 'delivered' },
    { ...order, id: 'scheduled', status: 'scheduled' },
  ];
  const groups = experience.groupActiveOrders(rows);
  assert.deepEqual(groups.map(group => group.key), ['pending', 'scheduled']);
  assert.deepEqual(groups[0].data.map(row => row.id), ['old', 'new']);
  assert.equal(groups[0].total, 200);
  assert.equal(experience.isActiveOrder(rows[3]), false);
});

test('La siguiente acción recorre el flujo y no ofrece acciones para pedidos finalizados o futuros', () => {
  for (const [before, next] of [['pending','confirmed'], ['confirmed','preparing'], ['preparing','delivered']]) {
    assert.equal(experience.nextOrderAction(before).status, next);
  }
  for (const status of ['ready','scheduled','delivered','cancelled','refunded']) assert.equal(experience.nextOrderAction(status), null);
});

test('Deshacer se limita a cambios reversibles y sin integración de despacho', () => {
  assert.equal(experience.canUndoOrderStatus(order, { status: 'preparing', uber_delivery_id: null }), true);
  assert.equal(experience.canUndoOrderStatus(order, { status: 'ready' }), false);
  assert.equal(experience.canUndoOrderStatus(order, { status: 'preparing', uber_delivery_id: 'uber-1' }), false);
  assert.equal(experience.canUndoOrderStatus({status: 'cancelled'}, {status: 'confirmed'}), false);
});

test('Los tiempos usan el límite de preparación, respetan programados y no alertan pedidos listos', () => {
  const now = Date.parse(at) + 31 * 60000;
  assert.equal(experience.orderWait(order, 30, now).late, true);
  assert.equal(experience.orderWait(order, 0, now).late, false);
  assert.equal(experience.orderWait(order, 31, now).late, false);
  assert.equal(experience.orderWait({...order, status:'ready'}, 30, now), null);
  assert.equal(experience.orderWait({...order, status:'delivered'}, 30, now), null);
  assert.equal(experience.orderWait({...order, status:'scheduled', scheduled_at:'2026-12-01T15:00:00Z'}, 30, now).label, 'Programado');
});

test('El estado del pago proviene de sus registros, independientemente del estado operativo', () => {
  const state = (status, payments, total = 100) => experience.paymentState({...order, status, payments, total});
  assert.equal(state('delivered', [{status:'pending',amount:100}]).key,'pending');
  assert.equal(state('cancelled', [{status:'paid',amount:100}]).key,'paid');
  assert.equal(state('refunded', [{status:'paid',amount:100}]).key,'paid');
  assert.equal(state('confirmed', [{status:'refunded',amount:100}]).key,'refunded');
  assert.equal(state('confirmed', [{status:'paid',amount:40},{status:'pending',amount:60}]).key,'partial');
  assert.equal(state('confirmed', [{status:'paid',amount:'40'},{status:'paid',amount:60}]).paid,100);
  assert.equal(state('confirmed', [],0).key,'free');
});

test('WhatsApp abre un borrador contextual correctamente codificado y conserva números internacionales', () => {
  const message = whatsapp.orderWhatsAppMessage({...order, order_number:'#123', customer_name:'José', status:'ready', delivery_type:'pickup'});
  assert.match(message, /José/); assert.match(message, /#123/); assert.match(message, /fue entregado/);
  const url = new URL(whatsapp.whatsappChatUrl('+56 9 1234 5678', message));
  assert.equal(url.pathname,'/56912345678'); assert.equal(url.searchParams.get('text'),message);
  assert.equal(whatsapp.whatsappChatUrl('+1 (202) 555-0191'),'https://wa.me/12025550191');
  assert.equal(whatsapp.whatsappChatUrl('9 1234 5678'),'https://wa.me/56912345678');
  assert.equal(whatsapp.whatsappChatUrl('javascript:alert(1)'),null);
  assert.match(whatsapp.orderWhatsAppMessage({...order,status:'refunded'}),/sobre la devolución/);
});

test('Los borradores se aíslan por usuario y tienda, conservan extras y no resucitan después de cobrar', async () => {
  const disk = new Map();
  let failWrite = false;
  globalThis.foodhubDraftStorage = {
    getItem: async key => disk.get(key) || null,
    setItem: async (key, value) => { await new Promise(resolve => setTimeout(resolve, 2)); if (failWrite) throw new Error('disk'); disk.set(key, value); },
    removeItem: async key => { if (failWrite) throw new Error('disk'); disk.delete(key); },
  };
  const repository = await moduleFrom(source('lib/posDraft.js').replace("import AsyncStorage from '@react-native-async-storage/async-storage';",'const AsyncStorage = globalThis.foodhubDraftStorage;'));
  const a = repository.posDraftKey({user:{id:'a'},org:{id:'shop'}});
  const b = repository.posDraftKey({user:{id:'b'},org:{id:'shop'}});
  const c = repository.posDraftKey({user:{id:'a'},org:{id:'other'}});
  assert.notEqual(a,b); assert.notEqual(a,c);
  await repository.loadPosDraft(a); await repository.loadPosDraft(b);
  const line = { id:'product|large|extra', productId:'product', name:'Pizza', qty:2, price:120,
    selection:{variants:[{optionId:'large',optionName:'Grande',price:10}],extras:[{id:'extra',name:'Queso',price:10}]} };
  repository.updatePosDraft(a,'cart',{[line.id]:line});
  await repository.persistPosDraft(a, repository.draftSnapshot(a).value);
  assert.deepEqual(repository.decodePosDraft(disk.get(a)).cart[line.id].selection,line.selection);
  assert.deepEqual(repository.draftSnapshot(b).value.cart,{});
  repository.updatePosDraft(a,'cart',cart => ({...cart,[line.id]:{...line,qty:3}}));
  await repository.clearPosDraft(a);
  assert.equal(disk.has(a),false); assert.deepEqual(repository.draftSnapshot(a).value.cart,{});
  await repository.loadPosDraft(a,true); assert.deepEqual(repository.draftSnapshot(a).value.cart,{});
  repository.updatePosDraft(a,'cart',{[line.id]:line});
  failWrite = true;
  await assert.rejects(repository.persistPosDraft(a, repository.draftSnapshot(a).value));
  assert.ok(repository.draftSnapshot(a).saveError);
  assert.equal(repository.draftSnapshot(a).value.cart[line.id].qty,2);
  failWrite = false;
  await repository.persistPosDraft(a, repository.draftSnapshot(a).value);
  assert.equal(repository.draftSnapshot(a).saveError,'');
  disk.set(c,'broken json'); await repository.loadPosDraft(c); assert.ok(repository.draftSnapshot(c).error);
  assert.equal(disk.get(c),'broken json');
  assert.throws(()=>repository.decodePosDraft({version:1,value:{cart:{x:{...line,qty:0}}}}));
});

test('La escritura del estado verifica sucursal y versión previa, devuelve datos e invalida caché solo si guarda', async () => {
  const {orderStatusPatch,isRevenueOrderStatus} = await moduleFrom(source('lib/orderStatus.js'));
  let conflict = false; let invalidated = 0; let scopeChecks = 0; let payload;
  globalThis.foodhubStatusTest = { orderStatusPatch,isRevenueOrderStatus,
    ACTIVE_ORDER_STATUSES:experience.ACTIVE_ORDER_STATUSES,HISTORY_ORDER_STATUSES:experience.HISTORY_ORDER_STATUSES,
    resetExperience:()=>{}, cachedFetch:async()=>({branchIds:['shop']}),peekCache:()=>null,clearAllCache:()=>{},invalidateCache:async()=>{invalidated++;},
    supabase:{from(){let patch;const q={select(){return q;},eq(){return q;},in(key,ids){assert.deepEqual(ids,['shop']);scopeChecks++;return q;},
      update(value){patch=value;payload=value;return q;},async single(){return patch ? conflict ? {error:new Error('conflict')} : {data:{id:order.id,status:patch.status,uber_delivery_id:null}} : {data:{id:order.id,uber_delivery_id:null}};}};return q;}}
  };
  const stripped=source('lib/store.js').replace(/^import[\s\S]*?from ['"][^'"]+['"];\s*/gm,'');
  const store=await moduleFrom('const {orderStatusPatch,isRevenueOrderStatus,ACTIVE_ORDER_STATUSES,HISTORY_ORDER_STATUSES,resetExperience,cachedFetch,peekCache,clearAllCache,invalidateCache,supabase}=globalThis.foodhubStatusTest;\n'+stripped);
  assert.equal((await store.updateOrderStatus(order,'ready')).status,'ready'); assert.ok(payload.ready_at); assert.equal(scopeChecks,2); assert.equal(invalidated,1);
  conflict=true; await assert.rejects(store.updateOrderStatus(order,'preparing'),/No se pudo guardar/); assert.equal(invalidated,1);
  await assert.rejects(store.updateOrderStatus(order,'paid'),/estado válido/);
});

test('Una respuesta anterior al cierre de sesión no repuebla caché ni borra una petición nueva', async () => {
  const disk = new Map();
  globalThis.foodhubCacheStorage = {getItem:async key=>disk.get(key)||null,setItem:async(key,value)=>disk.set(key,value),getAllKeys:async()=>[...disk.keys()],multiRemove:async keys=>keys.forEach(key=>disk.delete(key))};
  const cache = await moduleFrom(source('lib/cache.js').replace("import AsyncStorage from '@react-native-async-storage/async-storage';",'const AsyncStorage=globalThis.foodhubCacheStorage;'));
  let finishOld, finishNew;
  const first=cache.cachedFetch('store:me',()=>new Promise(resolve=>{finishOld=resolve;}),{persist:false});
  await new Promise(resolve=>setTimeout(resolve,0));
  cache.clearAllCache();
  const second=cache.cachedFetch('store:me',()=>new Promise(resolve=>{finishNew=resolve;}),{persist:false});
  await new Promise(resolve=>setTimeout(resolve,0));
  finishOld({user:'old'}); await first;
  assert.equal(cache.peekCache('store:me'),null);
  let duplicateCalls=0;
  const third=cache.cachedFetch('store:me',async()=>{duplicateCalls++;return {user:'unexpected'};},{persist:false});
  await new Promise(resolve=>setTimeout(resolve,0));
  finishNew({user:'new'});
  assert.deepEqual(await second,{user:'new'}); assert.deepEqual(await third,{user:'new'});
  assert.equal(duplicateCalls,0); assert.deepEqual(cache.peekCache('store:me'),{user:'new'});
});

test('Una lectura persistida que termina después del cierre de sesión tampoco repuebla caché', async () => {
  let releaseRead;
  let reads = 0;
  globalThis.foodhubLateCacheStorage = {
    getItem: async () => ++reads === 1 ? new Promise(resolve => { releaseRead = resolve; }) : null,
    setItem: async () => { throw new Error('No debe persistir una petición de otra sesión'); },
    getAllKeys: async () => [], multiRemove: async () => {},
  };
  const cache = await moduleFrom(source('lib/cache.js').replace("import AsyncStorage from '@react-native-async-storage/async-storage';", 'const AsyncStorage=globalThis.foodhubLateCacheStorage;'));
  const first = cache.cachedFetch('store:me', async () => ({ user: 'old' }));
  cache.clearAllCache();
  releaseRead(null);
  await first;
  assert.equal(cache.peekCache('store:me'), null);
});


test('Listo es un estado final, conserva ingresos y admite pedidos heredados como entregados', async () => {
  const statuses = await moduleFrom(source('lib/orderStatus.js'));
  for (const status of ['ready', 'delivered']) {
    assert.equal(experience.isActiveOrder({...order,status}),false);
    assert.ok(experience.HISTORY_ORDER_STATUSES.includes(status));
    assert.equal(experience.nextOrderAction(status),null);
    assert.equal(experience.orderWait({...order,status},30),null);
    assert.equal(statuses.isRevenueOrderStatus(status),true);
  }
  assert.equal(statuses.EDITABLE_ORDER_STATUSES.filter(status=>['ready','delivered'].includes(status)).length,1);
  assert.equal(statuses.orderStatusPatch('delivered').status,'delivered');
});


test('El menú superior clasifica cada etapa sin perder programados ni estados heredados', () => {
  assert.deepEqual(experience.ORDER_TABS.map(tab=>tab.label), ['Recibidos','En preparación','Listos']);
  for (const status of ['pending','confirmed','scheduled']) assert.equal(experience.orderMatchesTab({...order,status},'received'),true);
  assert.equal(experience.orderMatchesTab({...order,status:'preparing'},'preparing'),true);
  assert.equal(experience.orderMatchesTab({...order,status:'confirmed'},'preparing'),false);
  for (const status of ['ready','delivered']) {
    assert.equal(experience.orderMatchesTab({...order,status},'ready'),true);
    assert.equal(experience.orderMatchesTab({...order,status},'received'),false);
  }
  for (const status of ['cancelled','refunded']) {
    assert.equal(experience.orderMatchesTab({...order,status},'history'),false);
    assert.equal(experience.orderMatchesTab({...order,status},'ready'),false);
  }
  const groups=experience.groupActiveOrders([{...order,status:'confirmed'},{...order,id:'preparing',status:'preparing'}]);
  assert.equal(groups[0].title,'Recibidos'); assert.equal(groups[0].data.length,1);
  assert.equal(groups[1].title,'En preparación'); assert.equal(groups[1].data.length,1);
});


test('El total sin IVA usa el impuesto registrado y no vuelve a sumar delivery ni descuentos', async () => {
  const {orderTotalSummary}=await moduleFrom(source('lib/orderTotal.js'));
  assert.deepEqual(orderTotalSummary({total:13400,tax_amount:1900,delivery_fee:1500,discount_amount:1000,delivery_type:'delivery'}),
    {totalWithoutVat:11500,deliveryFee:1500,deliveryLabel:'Delivery'});
  assert.deepEqual(orderTotalSummary({total:'11900',tax_amount:'1900',delivery_fee:0,delivery_type:'pickup'}),
    {totalWithoutVat:10000,deliveryFee:0,deliveryLabel:'Retiro en local'});
  assert.equal(orderTotalSummary({total:10000,tax_amount:0,order_type:'dine_in'}).totalWithoutVat,10000);
  assert.equal(orderTotalSummary({total:10000,tax_amount:1900,order_type:'delivery'}).deliveryLabel,'Delivery');
  assert.equal(orderTotalSummary({total:10000,tax_amount:1900,delivery_type:'pickup',order_type:'delivery'}).deliveryLabel,'Retiro en local');
  assert.equal(orderTotalSummary({total:null,delivery_fee:'invalid'}).deliveryFee,0);
  assert.equal(orderTotalSummary({}).deliveryLabel,'Sin especificar');
});

test('El filtro combina origen, entrega y programación sin confundir retiro con local', async () => {
  const { orderMatchesFilter: matches } = await moduleFrom(source('lib/orderFilters.js'));
  const onlineDelivery = { order_type: 'online', delivery_type: 'delivery', payments: [] };
  assert.equal(matches(onlineDelivery, 'online'), true);
  assert.equal(matches(onlineDelivery, 'delivery'), true);
  assert.equal(matches(onlineDelivery, 'pickup'), false);
  assert.equal(matches({ order_type: 'delivery', delivery_type: 'pickup' }, 'delivery'), false);
  assert.equal(matches({ order_type: 'pickup' }, 'local'), false);
  assert.equal(matches({ order_type: 'dine_in' }, 'local'), true);
  assert.equal(matches({ payments: [{ method: 'whatsapp_pay' }] }, 'whatsapp'), true);
  assert.equal(matches({ payments: [{ method: 'online_gateway' }] }, 'online'), true);
  assert.equal(matches({ status: 'scheduled' }, 'scheduled'), true);
  assert.equal(matches({ status: 'delivered', scheduled_at: at }, 'scheduled'), true);
  assert.equal(matches({}, 'scheduled'), false);
  assert.equal(matches({}, 'all'), true);
});

test('Variantes importadas varias veces se muestran una vez con el precio más reciente', async () => {
  const variants = await moduleFrom(source('lib/productVariants.js'));
  const groups = variants.normalizeVariantGroups([
    { id: 'old', name: ' Variantes ', created_at: '2026-10-01', variant_options: [
      { id: 'old-medium', name: 'Mediana', price_modifier: -1999 }, { id: 'old-large', name: 'Familiar', price_modifier: 0 },
    ] },
    { id: 'new', name: 'VARIANTES', created_at: '2026-11-01', variant_options: [
      { id: 'new-large', name: 'Familiar', price_modifier: 0 }, { id: 'new-medium', name: 'Mediana', price_modifier: -2000 },
    ] },
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].id, 'new');
  assert.equal(groups[0].options.find(option => option.name === 'Mediana').price, -2000);
  assert.deepEqual(variants.mergeVariantSelection({ old: 'old-medium' }, groups), { new: 'new-medium' });
  const price = await moduleFrom(source('lib/productPrice.js').replace("import { normalizeVariantGroups } from './productVariants';", source('lib/productVariants.js')));
  assert.deepEqual(price.productPrice({ base_price: 12900, variant_groups: [
    { name: 'Variantes', variant_options: [{ name: 'Mediana', price_modifier: -2000 }] },
    { name: ' variantes ', variant_options: [{ name: 'Mediana', price_modifier: -1999 }] },
  ] }), { price: 10900, isFrom: false });
});

test('El selector muestra precios completos y conserva grupos diferentes y opciones activas', async () => {
  const variants = await moduleFrom(source('lib/productVariants.js'));
  const groups = variants.normalizeVariantGroups([
    { id: 'size', name: 'Tamaño', is_required: true, variant_options: [
      { id: 'a', name: 'A', price_modifier: 0, sort_order: 0 },
      { id: 'b', name: 'B', price_modifier: 4000, sort_order: 1 },
      { id: 'c', name: 'C', price_modifier: 8000, sort_order: 2 },
      { id: 'hidden', name: 'Oculta', price_modifier: 1, is_active: false },
    ] },
    { id: 'sauce', name: 'Salsa', variant_options: [{ id: 'salsa', name: 'Especial', price_modifier: 500 }] },
  ]);
  const size = groups.find(group => group.id === 'size');
  assert.equal(size.options.length, 3);
  assert.deepEqual(size.options.map(option => variants.variantProductPrice(12900, groups, {}, 'size', option)), [12900, 16900, 20900]);
  assert.equal(variants.variantProductPrice(12900, groups, { sauce: 'salsa' }, 'size', size.options[1]), 17400);
  assert.deepEqual(variants.mergeVariantSelection({}, groups), { size: 'a', sauce: 'salsa' });
  assert.equal(variants.normalizeVariantGroups([
    { name: 'Opciones', variant_options: [{ name: 'Tamaño', price_modifier: 0 }] },
    { name: 'Opciones', variant_options: [{ name: 'Sabor', price_modifier: 0 }] },
  ]).length, 2);
});

test('El detalle presenta la antigüedad sin inventar tiempo en cocina y conserva datos reales del pago', async () => {
  const display = await moduleFrom(source('lib/orderDetailPresentation.js'));
  const now = Date.parse('2026-11-28T15:14:00.000Z');
  assert.equal(display.orderTimingText({status:'confirmed',created_at:at},now),'El pedido ingresó hace 14 minutos');
  assert.equal(display.orderTimingText({status:'preparing',created_at:at},now),'En cocina · ingresó hace 14 minutos');
  assert.equal(display.orderTimingText({status:'confirmed',created_at:'invalid'},now),null);
  assert.deepEqual(display.paymentDetailsText({payments:[{status:'pending',method:'card',amount:100}]}),{description:'',reference:''});
  assert.deepEqual(display.paymentDetailsText({payments:[{status:'paid',method:'card',amount:100,reference_code:'not-an-online-id'}]}),{description:'El cliente pagó con Tarjeta',reference:''});
  assert.deepEqual(display.paymentDetailsText({payments:[{status:'paid',method:'online_gateway',amount:100,klap_order_id:'real-id'}]}),{description:'El cliente pagó con Klap',reference:'real-id'});
  assert.deepEqual(display.paymentDetailsText({payments:[{status:'paid',method:'cash',amount:40},{status:'paid',method:'card',amount:60}]}),{description:'El cliente pagó con Efectivo y Tarjeta',reference:''});
});

test('Los casos de pago del card distinguen el saldo pendiente del cobro completado y bloquean cobros anulados', async () => {
  const display = await moduleFrom(source('lib/orderDetailPresentation.js'));
  for (const status of ['pending', 'preparing', 'ready', 'delivered']) {
    assert.equal(display.paymentCardPresentation({key:'pending'}, status, true).canRegister, true);
  }
  for (const status of ['cancelled', 'refunded']) {
    assert.equal(display.paymentCardPresentation({key:'pending'}, status, true).canRegister, false);
  }
  const paid = display.paymentCardPresentation({key:'paid'}, 'delivered', true);
  assert.equal(paid.label, 'El pedido ha sido pagado');
  assert.equal(paid.tone, 'paid');
  assert.equal(paid.canRegister, false);
  assert.equal(paid.showMethod, true);
  const partial = display.paymentCardPresentation({key:'partial'}, 'confirmed', true);
  assert.equal(partial.label, 'Pedido con pago parcial');
  assert.equal(partial.canRegister, true);
  for (const key of ['refunded', 'free']) {
    const result = display.paymentCardPresentation({key,label:key}, 'delivered', true);
    assert.equal(result.label,key);
    assert.equal(result.showMethod,false);
    assert.equal(result.canRegister,false);
  }
  assert.equal(display.paymentCardPresentation({key:'pending'}, 'confirmed', false).canRegister,false);
});

test('Variantes: siempre obligatorias y por defecto la más barata', async () => {
  const variants = await moduleFrom(source('lib/productVariants.js'));
  const groups = variants.normalizeVariantGroups([
    { id: 'size', name: 'Tamaño', is_required: false, variant_options: [
      { id: 'big', name: 'Familiar', price_modifier: 3000, sort_order: 0 },
      { id: 'small', name: 'Individual', price_modifier: -1000, sort_order: 1 },
      { id: 'mid', name: 'Mediana', price_modifier: 0, sort_order: 2 },
    ] },
  ]);
  assert.equal(groups[0].required, true);
  assert.deepEqual(variants.mergeVariantSelection({}, groups), { size: 'small' });
  // Lo que ya eligió el usuario se respeta.
  assert.deepEqual(variants.mergeVariantSelection({ size: 'big' }, groups), { size: 'big' });
});
