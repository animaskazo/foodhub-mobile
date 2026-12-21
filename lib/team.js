import { supabase } from './supabase';
import { teamErrorMessage } from './teamState';

// Equipo del local: lectura directa de staff y cambios por la función create-staff
// (la misma que usa la web: crea el usuario, genera PIN temporal y activa/desactiva).
export async function fetchTeam(organizationId) {
  const { data, error } = await supabase.from('staff')
    .select('id, full_name, role, avatar_url, is_active')
    .eq('organization_id', organizationId)
    .order('full_name');
  if (error) throw new Error('No se pudo cargar el equipo.');
  return data || [];
}

async function callTeam(payload) {
  const { data, error } = await supabase.functions.invoke('create-staff', { body: payload });
  if (error) {
    // El mensaje real viene en el cuerpo de la respuesta.
    let message = '';
    try { message = (await error.context?.json?.())?.error || ''; } catch {}
    throw new Error(teamErrorMessage(message || error.message));
  }
  if (data?.error) throw new Error(teamErrorMessage(data.error));
  return data;
}

export const createSeller = ({ name, email, organizationId, role = 'cashier' }) =>
  callTeam({ action: 'create', email: email.trim(), full_name: name.trim(), organization_id: organizationId, role });
export const resetSellerPin = userId => callTeam({ action: 'reset-pin', user_id: userId });
export const setSellerActive = (userId, active) => callTeam({ action: 'set-active', user_id: userId, is_active: active });
