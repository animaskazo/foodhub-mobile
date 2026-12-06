import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../lib/pin.js', import.meta.url), 'utf8');
const pin = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('Formato: exactamente 6 dígitos', () => {
  for (const ok of ['482915', '000731']) assert.equal(pin.isPinFormat(ok), true);
  for (const bad of ['12345', '1234567', '12a456', '', ' 48291', null, 482915]) assert.equal(pin.isPinFormat(bad), false);
});

test('Rechaza PIN fáciles de adivinar y acepta los demás', () => {
  for (const weak of ['111111', '000000', '123456', '234567', '654321', '987654']) assert.match(pin.newPinProblem(weak), /fácil/);
  for (const ok of ['482915', '112233', '135790', '120456']) assert.equal(pin.newPinProblem(ok), null);
  assert.match(pin.newPinProblem('12'), /6 dígitos/);
});

test('Mensajes de inicio de sesión según el error de Supabase', () => {
  assert.equal(pin.loginErrorMessage('Invalid login credentials', true), 'PIN incorrecto.');
  assert.equal(pin.loginErrorMessage('Invalid login credentials', false), 'Correo, contraseña o PIN incorrectos.');
  assert.match(pin.loginErrorMessage('Request rate limit reached', true), /Demasiados intentos/);
  assert.match(pin.loginErrorMessage('TypeError: Network request failed', true), /conexión/);
  assert.match(pin.loginErrorMessage('Email not confirmed', false), /activada/);
  assert.equal(pin.loginErrorMessage('', true), 'No se pudo iniciar sesión.');
});

test('Guardar PIN: igual al temporal, sin red, sesión vencida', () => {
  assert.match(pin.savePinErrorMessage('New password should be different from the old password.'), /distinto al temporal/);
  assert.match(pin.savePinErrorMessage('Network request failed'), /Sin conexión/);
  assert.match(pin.savePinErrorMessage('Auth session missing!'), /sesión expiró/);
  assert.match(pin.savePinErrorMessage('Password should be at least 8 characters'), /rechazó/);
});

test('El modo de ingreso sale de la credencial usada y se consume una sola vez', () => {
  pin.noteLoginCredential('482915');
  assert.equal(pin.takeLoginMethod(), true);
  assert.equal(pin.takeLoginMethod(), null);
  pin.noteLoginCredential('MiClave2024');
  assert.equal(pin.takeLoginMethod(), false);
  pin.notePinLogin();
  assert.equal(pin.takeLoginMethod(), true);
});
