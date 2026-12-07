import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOperation, operationPatch, operationStatus, operationSummary } from '../lib/operationState.js';
import { memberActions, sortTeam, teamErrorMessage, formatPin, isEmail, memberSubtitle } from '../lib/teamState.js';

const base = { force_closed: false, instant_enabled: true, scheduling_enabled: false, delivery_modes: ['own'], uber_enabled: true,
  uber_client_id: 'c', uber_customer_id: 'u', accepts_local_payments: true, accepts_online_payments: true, online_payments_allowed: true };

test('Operación: lee las columnas igual que la web', () => {
  const s = normalizeOperation(base);
  assert.deepEqual([s.open, s.instant, s.scheduled, s.ownDelivery, s.uberDelivery, s.localPay, s.onlinePay], [true, true, false, true, false, true, true]);
  // Uber bloqueado por super admin: nunca aparece activo.
  assert.equal(normalizeOperation({ ...base, delivery_modes: ['uber_direct'], uber_enabled: false }).uberDelivery, false);
  // Sin delivery_modes: respaldo con delivery_mode/delivery_enabled.
  assert.equal(normalizeOperation({ delivery_enabled: true, delivery_mode: 'uber_direct' }).uberDelivery, true);
  assert.equal(normalizeOperation({ delivery_enabled: false, delivery_mode: 'own' }).ownDelivery, false);
  // Pago en línea solo si el super admin lo permite.
  assert.equal(normalizeOperation({ ...base, online_payments_allowed: false }).onlinePay, false);
});

test('Operación: cada interruptor guarda solo sus columnas', () => {
  const s = normalizeOperation(base);
  assert.deepEqual(operationPatch('open', false, s), { force_closed: true });
  assert.deepEqual(operationPatch('closedMessage', '  Volvemos 19:00 ', s), { closed_message: 'Volvemos 19:00' });
  assert.deepEqual(operationPatch('closedMessage', '   ', s), { closed_message: null });
  assert.deepEqual(operationPatch('uberDelivery', true, s), { delivery_modes: ['own', 'uber_direct'], delivery_mode: 'own', delivery_enabled: true });
  assert.deepEqual(operationPatch('ownDelivery', false, s), { delivery_modes: [], delivery_mode: 'own', delivery_enabled: false });
});

test('Operación: resumen de lo que ve el cliente', () => {
  const s = normalizeOperation(base);
  assert.equal(operationStatus({ ...s, open: false }).title, 'Tienda cerrada');
  assert.equal(operationStatus({ ...s, instant: false, scheduled: true }).title, 'Solo pedidos programados');
  assert.equal(operationStatus({ ...s, instant: false, scheduled: false }).title, 'Sin pedidos online');
  assert.equal(operationStatus(s).title, 'Recibiendo pedidos');
  assert.equal(operationSummary({ ...s, open: false }), 'Cerrada');
});

test('Equipo: acciones permitidas según rol', () => {
  assert.deepEqual(memberActions({ id: 'a', role: 'cashier' }, 'me'), { canResetPin: true, canToggleActive: true, active: true });
  assert.equal(memberActions({ id: 'o', role: 'owner' }, 'me').canToggleActive, false);
  assert.equal(memberActions({ id: 'x', role: 'admin' }, 'me').canResetPin, false);
  assert.equal(memberActions({ id: 'me', role: 'manager' }, 'me').canToggleActive, false);
  assert.equal(memberActions({ id: 'b', role: 'waiter', is_active: false }, 'me').canResetPin, false);
  assert.deepEqual(sortTeam([{ full_name: 'Zoe' }, { full_name: 'Ana', is_active: false }, { full_name: 'Beto' }]).map(m => m.full_name), ['Beto', 'Zoe', 'Ana']);
  assert.equal(memberSubtitle({ role: 'waiter', is_active: false }), 'Garzón · Inactivo');
  assert.equal(formatPin('482913'), '482 913');
  assert.equal(isEmail('maria@local.cl'), true);
  assert.equal(isEmail('maria@'), false);
  assert.equal(teamErrorMessage('A user with this email address has already been registered'), 'Ya hay una cuenta con ese correo.');
});
