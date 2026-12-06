import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { onExperienceReset } from '../lib/experienceEvents';
import { getMyStore } from '../lib/store';
import { clearPosDraft, draftSnapshot, loadPosDraft, persistPosDraft, posDraftKey, subscribeDraft, updatePosDraft } from '../lib/posDraft';

export default function usePosDraft() {
  const [key, setKey] = useState(null);
  const [ownerError, setOwnerError] = useState('');
  const generation = useRef(0);
  useEffect(() => onExperienceReset(() => {
    generation.current += 1; setKey(null);
    setOwnerError('La sesión terminó. Vuelve a iniciar sesión para continuar.');
  }), []);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let mounted = true;
    const scope = generation.current;
    getMyStore().then(store => {
      if (!mounted || scope !== generation.current) return;
      const nextKey = posDraftKey(store);
      setOwnerError(''); setKey(nextKey);
      loadPosDraft(nextKey);
    }).catch(() => { if (mounted && scope === generation.current) setOwnerError('No se pudo recuperar la venta de este usuario.'); });
    return () => { mounted = false; };
  }, [attempt]);
  const subscribe = useCallback(listener => subscribeDraft(key, listener), [key]);
  const snapshot = useCallback(() => draftSnapshot(key), [key]);
  const state = useSyncExternalStore(subscribe, snapshot, snapshot);
  const setField = useCallback((field, value) => { if (key) updatePosDraft(key, field, value); }, [key]);
  const setCart = useCallback(value => setField('cart', value), [setField]);
  const setCoupon = useCallback(value => setField('coupon', value), [setField]);
  const setCustomer = useCallback(value => setField('customer', value), [setField]);
  const setMethod = useCallback(value => setField('method', value), [setField]);
  const setTable = useCallback(value => setField('table', value), [setField]);
  const flush = useCallback(() => key ? persistPosDraft(key, draftSnapshot(key).value) : Promise.resolve(), [key]);
  const clear = useCallback(() => key ? clearPosDraft(key) : Promise.resolve(), [key]);
  const retry = useCallback(() => { if (key) loadPosDraft(key, true); else setAttempt(value => value + 1); }, [key]);
  return { ...state.value, setCart, setCoupon, setCustomer, setMethod, setTable, flush, clear, retry,
    canDiscard: !!key, loading: !ownerError && !state.loaded, error: ownerError || state.error, saveError: state.saveError };
}
