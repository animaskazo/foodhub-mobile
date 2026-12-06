import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { supabase } from './supabase';

let channelCount = 0;

/**
 * Llama a `onChange` cuando cambian pedidos o pagos del negocio (Supabase Realtime),
 * igual que el dashboard del POS web. Agrupa ráfagas de eventos en una sola recarga,
 * recarga al volver la app a primer plano y, como respaldo por si el socket se cae,
 * recarga cada `fallbackMs` mientras la pantalla está activa.
 * RLS filtra los eventos: solo llegan los del negocio del usuario.
 */
export function useOrdersRealtime({ organizationId, enabled = true, onChange, debounceMs = 400, fallbackMs = 30000 }) {
  const callback = useRef(onChange);
  callback.current = onChange;

  useEffect(() => {
    if (!enabled || !organizationId) return undefined;
    let timer = null;
    const fire = () => {
      clearTimeout(timer);
      timer = setTimeout(() => callback.current?.(), debounceMs);
    };

    const filter = `organization_id=eq.${organizationId}`;
    const channel = supabase
      .channel(`mobile-orders-${organizationId}-${++channelCount}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter }, fire)
      // payments no tiene organization_id: llegan los del negocio por RLS.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, fire)
      .subscribe(status => {
        // Al (re)conectar se pudieron perder eventos: recarga una vez.
        if (status === 'SUBSCRIBED') fire();
      });

    let appState = AppState.currentState;
    const appSub = AppState.addEventListener('change', next => {
      if (appState.match(/inactive|background/) && next === 'active') fire();
      appState = next;
    });
    const poll = setInterval(() => { if (AppState.currentState === 'active') fire(); }, fallbackMs);

    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      appSub.remove();
      supabase.removeChannel(channel);
    };
  }, [organizationId, enabled, debounceMs, fallbackMs]);
}
