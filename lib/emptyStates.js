// Estado vacío de cada columna de Pedidos (pura: se prueba con node --test).
// Si la columna está vacía pero hay pedidos en otras, ofrece atajos a ellas.
export const ACTIVE_STATUSES = {
  received: ['pending', 'confirmed', 'scheduled'],
  preparing: ['preparing'],
  ready: ['ready'], // "Listos" también muestra entregados, pero solo cuentan los por entregar.
};

export const countActive = (orders, matches = () => true) => Object.fromEntries(
  Object.entries(ACTIVE_STATUSES).map(([tab, statuses]) => [tab,
    (orders || []).filter(order => statuses.includes(order.status) && matches(order)).length]),
);

const COPY = {
  received: { title: 'Nada por aceptar', chip: n => `${n} por aceptar` },
  preparing: { title: 'Cocina despejada', chip: n => `${n} en preparación` },
  ready: { title: 'Nada por entregar', chip: n => `${n} ${n === 1 ? 'listo' : 'listos'}` },
};

export function emptyStateFor(tab, counts, { query = '', filtered = false } = {}) {
  if (query || filtered) {
    return {
      kind: 'noResults', title: 'Sin resultados',
      text: query ? `No hay pedidos que coincidan con “${query}”.` : 'No hay pedidos con este filtro.',
      shortcuts: [], clearFilters: true,
    };
  }
  const shortcuts = Object.keys(ACTIVE_STATUSES)
    .filter(other => other !== tab && counts?.[other] > 0)
    .map(other => ({ tab: other, label: COPY[other].chip(counts[other]) }));
  return {
    kind: tab, title: COPY[tab]?.title || 'Sin pedidos',
    text: shortcuts.length ? 'Hay pedidos en otras columnas:' : 'No hay pedidos activos. Te avisamos con un sonido cuando llegue uno.',
    shortcuts, clearFilters: false,
  };
}

export const daySummaryText = ({ orders, revenue }, fmtMoney) =>
  `Hoy: ${orders} ${orders === 1 ? 'pedido' : 'pedidos'} · ${fmtMoney(revenue)}`;
