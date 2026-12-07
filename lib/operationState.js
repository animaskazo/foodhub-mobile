// Estado de operación del local (columnas de organizations que también edita la web).
// Funciones puras: se prueban con node --test (tests/operation.test.mjs).

// Sin secretos (klap_api_key, uber_client_secret): solo lo necesario para mostrar los interruptores.
export const OPERATION_COLUMNS = [
  'id', 'force_closed', 'closed_message', 'instant_enabled', 'scheduling_enabled',
  'delivery_enabled', 'delivery_mode', 'delivery_modes', 'uber_enabled', 'uber_client_id', 'uber_customer_id',
  'accepts_local_payments', 'accepts_online_payments', 'online_payments_allowed',
].join(', ');

// Igual que la web (DeliverySettingsView): delivery_modes manda; delivery_mode es el respaldo antiguo.
function deliveryModesOf(row, uberAllowed) {
  if (Array.isArray(row.delivery_modes)) {
    const modes = row.delivery_modes.filter(mode => mode === 'own' || mode === 'uber_direct');
    return uberAllowed ? modes : modes.filter(mode => mode !== 'uber_direct');
  }
  if (!row.delivery_enabled) return [];
  const legacy = row.delivery_mode || 'own';
  return [!uberAllowed && legacy === 'uber_direct' ? 'own' : legacy];
}

export function normalizeOperation(row = {}) {
  const uberAllowed = row.uber_enabled !== false;
  const modes = deliveryModesOf(row, uberAllowed);
  return {
    open: row.force_closed !== true,
    closedMessage: row.closed_message || '',
    instant: row.instant_enabled !== false,
    scheduled: row.scheduling_enabled === true,
    ownDelivery: modes.includes('own'),
    uberDelivery: modes.includes('uber_direct'),
    uberLocked: !uberAllowed,
    uberConfigured: !!(row.uber_client_id && row.uber_customer_id),
    localPay: row.accepts_local_payments !== false,
    onlinePay: row.accepts_online_payments !== false && row.online_payments_allowed === true,
    onlineAllowed: row.online_payments_allowed === true,
  };
}

// Cambio de un interruptor -> columnas a guardar.
export function operationPatch(key, value, state) {
  switch (key) {
    case 'open': return { force_closed: !value };
    case 'closedMessage': return { closed_message: String(value || '').trim() || null };
    case 'instant': return { instant_enabled: !!value };
    case 'scheduled': return { scheduling_enabled: !!value };
    case 'localPay': return { accepts_local_payments: !!value };
    case 'onlinePay': return { accepts_online_payments: !!value };
    case 'ownDelivery':
    case 'uberDelivery': {
      const next = { ...state, [key]: !!value };
      const modes = [next.ownDelivery && 'own', next.uberDelivery && 'uber_direct'].filter(Boolean);
      // Sin interruptor maestro: delivery_enabled sale de los métodos activos (como en la web).
      return { delivery_modes: modes, delivery_mode: modes[0] || 'own', delivery_enabled: modes.length > 0 };
    }
    default: throw new Error(`Ajuste desconocido: ${key}`);
  }
}

// Resumen grande de la parte superior: qué ve hoy el cliente.
export function operationStatus(state) {
  if (!state.open) {
    return { tone: 'closed', title: 'Tienda cerrada', detail: 'Tus clientes ven el menú, pero no pueden hacer pedidos.' };
  }
  if (!state.instant && !state.scheduled) {
    return { tone: 'paused', title: 'Sin pedidos online', detail: 'Activa «Para ahora» o «Programados» para volver a recibir pedidos.' };
  }
  if (!state.instant) {
    return { tone: 'paused', title: 'Solo pedidos programados', detail: 'Tus clientes pueden agendar para más tarde, no pedir para ahora.' };
  }
  const delivery = state.ownDelivery || state.uberDelivery;
  return { tone: 'open', title: 'Recibiendo pedidos', detail: delivery ? 'Retiro y delivery, dentro de tu horario comercial.' : 'Solo retiro, dentro de tu horario comercial.' };
}

// Resumen corto para la fila del perfil.
export const operationSummary = state => (!state ? '' : !state.open ? 'Cerrada' : !state.instant && !state.scheduled ? 'Sin pedidos' : 'Abierta');
