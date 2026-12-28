import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
let serial = 0;
const moduleFrom = code => import(`data:text/javascript;base64,${Buffer.from(code + `\n// ${++serial}`).toString('base64')}`);
const discountsUrl = new URL('../lib/discounts.js', import.meta.url).href;
const formCode = source('lib/productEditorForm.js').replace("import { normalizeVariantGroups } from './productVariants';", source('lib/productVariants.js'))
  .replace("from './discounts';", `from '${discountsUrl}';`);
const form = await moduleFrom(formCode);
const product = { id: 'product', organization_id: 'org', updated_at: '2026-11-30', name: 'Pizza', base_price: 12900, status: 'available', product_images: [{ id:'second',url:'https://example.com/2.jpg' },{ id:'primary',url:'https://example.com/1.jpg',is_primary:true }], product_categories: [{category_id:'pizza'}], variant_groups: [{id:'size',name:'Tamaño',variant_options:[{id:'small',name:'Personal',price_modifier:-6000},{id:'large',name:'Familiar',price_modifier:0}]}] };

test('El editor presenta la imagen principal y precios completos sin cambiar variantes al editar solo el nombre', () => {
  const draft = form.productEditorDraft(product);
  assert.equal(draft.images[0].id, 'primary');
  assert.equal(draft.groups[0].options.find(option => option.id === 'small').price, '6900');
  assert.equal(form.productEditorPayload({...draft,name:'Pizza nueva'},draft).groups,null);
  const payload = form.productEditorPayload({...draft,price:'15000'},draft);
  assert.equal(payload.groups[0].options.find(option => option.id === 'small').modifier,-8100);
  assert.equal(payload.groups[0].options.find(option => option.id === 'large').modifier,-2100);
  assert.deepEqual(payload.category_ids,['pizza']);
});

test('No permite nombres vacíos, importes inválidos ni variantes repetidas', () => {
  const draft = form.productEditorDraft(product);
  for (const price of ['', '-1', '1.5', 'Infinity']) assert.throws(() => form.validateProductDraft({...draft,price}),/precio válido/);
  assert.throws(() => form.validateProductDraft({...draft,name:' '}),/nombre/);
  const group = draft.groups[0];
  assert.throws(() => form.validateProductDraft({...draft,groups:[{...group,options:[group.options[0],{...group.options[0],id:'copy'}]}]}),/repetidas/);
});

test('Guardar usa la versión y producto originales y no informa éxito cuando falla la operación atómica', async () => {
  const calls = [];
  globalThis.editorTestApi = {
    rpc: async (name,args) => { calls.push({name,args}); return {error:{message:'El producto cambió'}}; },
  };
  let invalidations = 0;
  globalThis.editorTestInvalidate = () => { invalidations++; };
  const code = source('lib/productEditor.js').replace("from './discounts';", `from '${discountsUrl}';`)
    .replace("import { Platform } from 'react-native';", "const Platform={OS:'ios'};")
    .replace("import { File } from 'expo-file-system';", 'const File=class {};')
    .replace("import { randomUUID } from 'expo-crypto';", "const randomUUID=()=> 'unique';")
    .replace("import { supabase } from './supabase';", 'const supabase=globalThis.editorTestApi;')
    .replace("import { getMyStore } from './store';", "const getMyStore=async()=>({org:{id:'org'}});")
    .replace("import { getManagedCategories } from './products';", 'const getManagedCategories=async()=>[];')
    .replace("import { invalidateCache } from './cache';", 'const invalidateCache=globalThis.editorTestInvalidate;')
    .replace("import { productEditorPayload } from './productEditorForm';",formCode);
  const service = await moduleFrom(code);
  const draft = form.productEditorDraft(product);
  await assert.rejects(service.saveEditedProduct(product,{...draft,name:'Nueva'},draft),/El producto cambió/);
  assert.equal(calls.length,1);
  assert.equal(calls[0].name,'save_mobile_product');
  assert.equal(calls[0].args.p_expected_updated_at,product.updated_at);
  assert.equal(calls[0].args.p_product_id,product.id);
  assert.equal(invalidations,0);
  globalThis.editorTestApi.rpc=async()=>({data:{id:'product'}});
  assert.equal((await service.saveEditedProduct(product,{...draft,name:'Nueva'},draft)).id,'product');
  assert.equal(invalidations,3);
  await assert.rejects(service.saveEditedProduct({...product,organization_id:'other'},draft,draft),/tienda cambió/);
  delete globalThis.editorTestApi; delete globalThis.editorTestInvalidate;
});
