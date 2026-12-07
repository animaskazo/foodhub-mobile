// Reglas del equipo (puras, probadas en tests/operation.test.mjs).
import { roleLabel } from './roles.js';

export const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

// Igual que create-staff: al dueño y a los administradores no se les cambia el PIN desde aquí,
// y nadie se desactiva a sí mismo.
export function memberActions(member, myId) {
  const protectedRole = ['owner', 'admin'].includes(member.role);
  const active = member.is_active !== false;
  return {
    canResetPin: !protectedRole && active,
    canToggleActive: member.id !== myId && member.role !== 'owner',
    active,
  };
}

export const memberSubtitle = member => `${roleLabel(member)}${member.is_active === false ? ' · Inactivo' : ''}`;

// Activos primero (por nombre); los inactivos al final.
export const sortTeam = members => [...members].sort((a, b) =>
  (a.is_active === false) - (b.is_active === false) || String(a.full_name || '').localeCompare(String(b.full_name || ''), 'es'));

export function teamErrorMessage(raw) {
  const text = String(raw || '');
  if (/already|registered|exists|existe/i.test(text)) return 'Ya hay una cuenta con ese correo.';
  if (/fetch|network|Failed to send/i.test(text)) return 'No se pudo conectar. Revisa la conexión e inténtalo de nuevo.';
  if (/Solo|permis|403|forbidden/i.test(text)) return 'Tu cuenta no tiene permiso para administrar el equipo.';
  return text || 'No se pudo completar. Inténtalo de nuevo.';
}

// "482913" -> "482 913" para leerlo y dictarlo fácil.
export const formatPin = pin => String(pin || '').replace(/^(\d{3})(\d{3})$/, '$1 $2');
