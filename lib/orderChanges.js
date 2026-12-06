// Qué cambió entre dos cargas de pedidos (Realtime). Pura, para poder probarla con node --test.
// - added:   pedidos que no estaban (nuevos).
// - updated: pedidos que siguen pero cambiaron de estado.
// - removed: ids que ya no vienen (anulados/borrados o que salieron del rango cargado).
export function diffOrders(before, next) {
  const previous = new Map(before.map(order => [order.id, order]));
  const incoming = new Set(next.map(order => order.id));
  const added = [];
  const updated = [];
  for (const order of next) {
    const old = previous.get(order.id);
    if (!old) added.push(order);
    else if (old.status !== order.status) updated.push(order);
  }
  const removed = before.filter(order => !incoming.has(order.id)).map(order => order.id);
  return { added, updated, removed, changed: added.length + updated.length + removed.length > 0 };
}

// Una recarga trae solo la primera página del historial: conserva lo que el usuario
// cargó con "Cargar más" (más antiguo que la página nueva) para que no desaparezca.
export function mergeKeepingOlder(current, next, oldestFetchedAt) {
  if (!oldestFetchedAt) return next;
  const ids = new Set(next.map(order => order.id));
  const older = current.filter(order => !ids.has(order.id) && order.created_at && order.created_at < oldestFetchedAt);
  return older.length ? [...next, ...older] : next;
}
