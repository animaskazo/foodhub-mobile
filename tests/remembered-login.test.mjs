import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../lib/rememberedAccountStorage.js', import.meta.url), 'utf8');
const { createRememberedAccountStorage } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
function fixture() {
  const values = new Map();
  const storage = { getItem: async key => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); }, removeItem: async key => { values.delete(key); } };
  return { values, storage, account: createRememberedAccountStorage(storage) };
}
const user = { id: 'user-a', email: 'account@example.com', password: 'never-store', access_token: 'never-store' };
const org = { id: 'store-a', name: 'Mi negocio', logo_url: 'https://example.com/logo.png', private_data: 'never-store' };
test('Recuerda correo, negocio y foto tras un reinicio sin almacenar contraseñas, tokens ni campos adicionales', async () => {
  const { account, storage, values } = fixture();
  await account.save({ user, org, password: 'never-store' });
  const restored = await createRememberedAccountStorage(storage).read();
  assert.deepEqual(restored, { version: 1, userId: user.id, email: user.email, storeName: org.name, logoUrl: org.logo_url });
  assert.equal([...values.values()].join('').includes('never-store'), false);
  assert.equal(Object.hasOwn(restored, 'password'), false);
});
test('Cambiar de cuenta elimina el perfil incluso si había un guardado en curso', async () => {
  const { account } = fixture();
  const saving = account.save({ user, org });
  const forgetting = account.forget();
  await Promise.all([saving, forgetting]);
  assert.equal(await account.read(), null);
  await account.save({ user: { id: 'user-b', email: 'other@example.com' }, org: { name: 'Otro negocio' } });
  const restored = await account.read();
  assert.equal(restored.userId, 'user-b');
  assert.equal(restored.storeName, 'Otro negocio');
  assert.equal(restored.logoUrl, null);
});
test('Datos dañados o almacenamiento no disponible permiten volver al login normal', async () => {
  const account = createRememberedAccountStorage({ getItem: async () => '{bad-json' });
  assert.equal(await account.read(), null);
  const failed = createRememberedAccountStorage({ getItem: async () => { throw Error('disk'); }, setItem: async () => { throw Error('disk'); }, removeItem: async () => { throw Error('disk'); } });
  assert.equal(await failed.read(), null);
  await assert.doesNotReject(failed.save({user,org}));
  await assert.doesNotReject(failed.forget());
});
test('Rechaza perfiles sin usuario o correo y no permite URLs locales en la foto', async () => {
  const { account, values } = fixture();
  assert.equal(await account.save({user:{id:'id'},org}),null);
  assert.equal(values.size,0);
  await account.save({user,org:{...org,logo_url:'file:///private/file'}});
  assert.equal((await account.read()).logoUrl,null);
});
