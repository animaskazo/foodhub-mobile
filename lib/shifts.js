import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

// Apertura y cierre de caja: misma lógica y tablas que el POS web
// (src/services/shiftService.js). La configuración vive en organizations.settings:
// shifts_enabled, block_pos_when_closed, require_starting_cash, require_ending_cash.

// Siempre fresco: un administrador puede activar la caja desde el panel web en cualquier momento.
export async function fetchShiftSettings(organizationId) {
  const { data, error } = await supabase.from('organizations').select('settings').eq('id', organizationId).single();
  if (error) throw error;
  return data?.settings || {};
}

// Turno abierto actual (o null). Tolera filas duplicadas heredadas tomando la más reciente.
export async function getCurrentShift(organizationId) {
  const { data, error } = await supabase
    .from('shifts')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('status', 'open')
    .order('start_time', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.opened_by) return data || null;
  const { data: staff } = await supabase.from('staff').select('full_name').eq('id', data.opened_by).maybeSingle();
  return { ...data, opened_by_name: staff?.full_name || null };
}

export async function openShift({ organizationId, startingBalance = 0, userId }) {
  const { data, error } = await supabase
    .from('shifts')
    .insert([{ organization_id: organizationId, starting_balance: startingBalance, status: 'open', opened_by: userId, start_time: new Date().toISOString() }])
    .select()
    .single();
  if (error) {
    // 23505: índice único shifts_one_open_per_org → alguien abrió la caja antes.
    if (error.code === '23505') throw new Error('Ya hay una caja abierta. Vuelve a cargar para verla.');
    if (error.code === '42501') throw new Error('Tu rol no puede abrir la caja. Pídeselo a un vendedor o encargado.');
    throw new Error(error.message || 'No se pudo abrir la caja.');
  }
  return data;
}

const isMissingColumn = error => error?.code === 'PGRST204' || error?.code === '42703';

// Cierra el turno con el arqueo. Solo actúa si sigue abierto, para que dos cierres no se pisen.
export async function closeShift({ shiftId, countedCash, expectedCash, totalSales, userId }) {
  const base = {
    ending_balance: countedCash,
    reported_balance: countedCash,
    total_sales: totalSales,
    status: 'closed',
    end_time: new Date().toISOString(),
    closed_by: userId,
  };
  const withAudit = { ...base, expected_cash: expectedCash, cash_difference: countedCash == null ? null : countedCash - expectedCash };
  const run = payload => supabase.from('shifts').update(payload).eq('id', shiftId).eq('status', 'open').select().maybeSingle();
  let { data, error } = await run(withAudit);
  if (error && isMissingColumn(error)) ({ data, error } = await run(base));
  if (error) throw new Error(error.code === '42501' ? 'Tu rol no puede cerrar la caja.' : error.message || 'No se pudo cerrar la caja.');
  if (!data) throw new Error('Esta caja ya fue cerrada por otra persona.');
  return data;
}

const classifyMethod = raw => {
  const method = String(raw || '').toLowerCase();
  if (method.includes('cash') || method === 'efectivo') return 'cash';
  if (method.includes('card') || ['tarjeta', 'debito', 'credito'].includes(method)) return 'card';
  if (method.includes('transfer') || method === 'transferencia') return 'transfer';
  if (method.includes('online') || ['klap', 'webpay', 'gateway'].includes(method)) return 'online';
  return 'other';
};

// Ventas del turno por hora de cobro (paid_at). Efectivo esperado = fondo inicial + ventas en efectivo.
export async function getShiftSales(shift, endTime = new Date().toISOString()) {
  const { data, error } = await supabase
    .from('payments')
    .select('order_id, method, amount, status, paid_at, orders!inner ( id, organization_id, status )')
    .eq('orders.organization_id', shift.organization_id)
    .neq('orders.status', 'cancelled')
    .eq('status', 'paid')
    .gte('paid_at', shift.start_time)
    .lte('paid_at', endTime);
  if (error) throw error;
  const totals = { cash: 0, card: 0, transfer: 0, online: 0, other: 0 };
  const orders = new Set();
  let total = 0;
  (data || []).forEach(payment => {
    const amount = Number(payment.amount || 0);
    total += amount;
    totals[classifyMethod(payment.method)] += amount;
    orders.add(payment.order_id);
  });
  const starting = Number(shift.starting_balance || 0);
  return { total, ...totals, starting, expectedCash: starting + totals.cash, orderCount: orders.size };
}

/**
 * Estado de caja del negocio: configuración + turno abierto. `enabled` evita
 * consultas cuando la pantalla no está visible. `refresh` vuelve a leer ambos.
 */
export function useCashRegister(organizationId, enabled = true) {
  const [state, setState] = useState({ loading: true, settings: null, shift: null, error: '' });
  const request = useRef(0);
  const refresh = useCallback(async () => {
    if (!organizationId) return;
    const id = ++request.current;
    try {
      const settings = await fetchShiftSettings(organizationId);
      const shift = settings.shifts_enabled ? await getCurrentShift(organizationId) : null;
      if (id === request.current) setState({ loading: false, settings, shift, error: '' });
    } catch (err) {
      if (id === request.current) setState(current => ({ ...current, loading: false, error: err.message || 'No se pudo revisar la caja.' }));
    }
  }, [organizationId]);
  useEffect(() => { if (enabled) refresh(); }, [enabled, refresh]);
  const settings = state.settings || {};
  return {
    ...state,
    refresh,
    setShift: shift => setState(current => ({ ...current, shift })),
    enabledShifts: settings.shifts_enabled === true,
    blocksPos: settings.shifts_enabled === true && settings.block_pos_when_closed === true,
    requireStarting: !!settings.require_starting_cash,
    requireEnding: !!settings.require_ending_cash,
  };
}
