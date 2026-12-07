import { supabase } from './supabase';
import { OPERATION_COLUMNS, normalizeOperation, operationPatch } from './operationState';

export async function fetchOperation(organizationId) {
  const { data, error } = await supabase.from('organizations')
    .select(OPERATION_COLUMNS).eq('id', organizationId).single();
  if (error || !data) throw new Error('No se pudo cargar la operación del local.');
  return normalizeOperation(data);
}

// Guarda un solo ajuste y devuelve el estado confirmado por el servidor.
export async function saveOperation(organizationId, key, value, state) {
  const patch = operationPatch(key, value, state);
  const { data, error } = await supabase.from('organizations')
    .update(patch).eq('id', organizationId).select(OPERATION_COLUMNS).single();
  if (error || !data) throw new Error('No se pudo guardar. Revisa la conexión e inténtalo de nuevo.');
  return normalizeOperation(data);
}
