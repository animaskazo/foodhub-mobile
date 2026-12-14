import { useEffect, useRef } from 'react';
import { supabase } from './supabase';
import { Image } from 'expo-image';
import { getOrderById } from './store';
import { findCachedProductImage } from './pos';
import { isRemoteChannel } from './newOrderSound';

// Canal de eventos entre quien detecta pedidos nuevos (App, con la sesión del negocio)
// y quien los muestra (el aviso, montado sobre todas las pantallas en el layout raíz).
const listeners = new Set();
export function subscribeNewOrders(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function emitNewOrder(order) {
  listeners.forEach(listener => listener(order));
}

// Pedir que Pedidos abra el detalle de un pedido. Si Pedidos aún no escucha, queda pendiente.
const openListeners = new Set();
let pendingOpen = null;
export function requestOpenOrder(order) {
  if (openListeners.size) openListeners.forEach(listener => listener(order));
  else pendingOpen = order;
}
export function subscribeOpenOrder(listener) {
  openListeners.add(listener);
  if (pendingOpen) { const order = pendingOpen; pendingOpen = null; listener(order); }
  return () => openListeners.delete(listener);
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Foto principal del producto (o la del catálogo en caché si el pedido no la trae).
export function orderItemImage(item) {
  const images = [...(item?.products?.product_images || [])]
    .sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary) || (a.sort_order || 0) - (b.sort_order || 0));
  return images[0]?.url || findCachedProductImage(item?.product_name) || null;
}

// Descarga las miniaturas antes de mostrar el aviso (máximo 1,2 s) para que no aparezcan de a poco.
function prefetchThumbnails(order) {
  const urls = [...new Set((order?.order_items || []).slice(0, 6).map(orderItemImage).filter(url => /^https?:/.test(url || '')))];
  if (!urls.length) return Promise.resolve();
  return Promise.race([Image.prefetch(urls, 'memory-disk').catch(() => {}), wait(1200)]);
}
let channelCount = 0;

/**
 * Escucha los INSERT de pedidos del negocio y avisa los que nadie del local ingresó
 * (tienda online y WhatsApp). Los productos se guardan justo después del pedido:
 * espera un momento y reintenta una vez si aún no llegan.
 */
export function useNewOrderAlerts({ organizationId, branchIds, enabled = true }) {
  const branches = useRef(branchIds);
  useEffect(() => { branches.current = branchIds; }, [branchIds]);

  useEffect(() => {
    if (!enabled || !organizationId) return undefined;
    let cancelled = false;
    const seen = new Set();
    const handle = async row => {
      if (!row?.id || seen.has(row.id)) return;
      seen.add(row.id);
      if (!isRemoteChannel(row)) return;
      const ids = branches.current || [];
      if (ids.length && row.branch_id && !ids.includes(row.branch_id)) return;
      let order = null;
      for (const delay of [900, 2500]) {
        await wait(delay);
        if (cancelled) return;
        try { order = await getOrderById(row.id); } catch { /* se avisa con lo que llegó */ }
        if (order?.order_items?.length) break;
      }
      if (order) await prefetchThumbnails(order);
      if (!cancelled) emitNewOrder(order || row);
    };
    const channel = supabase
      .channel(`mobile-new-orders-${organizationId}-${++channelCount}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders', filter: `organization_id=eq.${organizationId}` }, payload => handle(payload.new))
      .subscribe();
    return () => { cancelled = true; supabase.removeChannel(channel); };
  }, [organizationId, enabled]);
}
