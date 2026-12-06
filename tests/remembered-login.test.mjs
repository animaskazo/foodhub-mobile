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
  assert.deepEqual(restored, { version: 2, userId: user.id, email: user.email, storeName: org.name, logoUrl: org.logo_url, fullName: '', avatarUrl: null, pin: false });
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

test('Vendedor: recuerda nombre y foto, y que entra con PIN; dueño y admin siguen con contraseña', async () => {
  const { account } = fixture();
  await account.save({ user, org, staff: { role: 'cashier', full_name: 'Camila Rojas', avatar_url: 'https://example.com/a.jpg' } });
  const seller = await account.read();
  assert.equal(seller.pin, true);
  assert.equal(seller.fullName, 'Camila Rojas');
  assert.equal(seller.avatarUrl, 'https://example.com/a.jpg');
  for (const role of ['owner', 'admin']) {
    await account.save({ user, org, staff: { role } });
    assert.equal((await account.read()).pin, false);
  }
  await account.save({ user, org, staff: { role: 'manager' } });
  assert.equal((await account.read()).pin, true);
});
test('Un perfil guardado por la versión anterior se sigue leyendo (sin PIN)', async () => {
  const { storage, values } = fixture();
  values.set('foodhub:last-login:v1', JSON.stringify({ version: 1, userId: 'u', email: 'a@b.cl', storeName: 'X', logoUrl: null }));
  const restored = await createRememberedAccountStorage(storage).read();
  assert.equal(restored.email, 'a@b.cl');
  assert.equal(restored.pin, false);
});

test('Manda la credencial real: un encargado con contraseña no ve el teclado de PIN, un admin con PIN sí', async () => {
  const { account } = fixture();
  await account.save({ user, org, staff: { role: 'manager' }, pin: false });
  assert.equal((await account.read()).pin, false);
  await account.save({ user, org, staff: { role: 'admin' }, pin: true });
  assert.equal((await account.read()).pin, true);
});
