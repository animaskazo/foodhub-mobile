// Propina sugerida en cuentas de mesa (en Chile, 10% voluntario).
export const SUGGESTED_TIP_RATE = 0.1;

/** Propina sugerida en pesos, redondeada. */
export const suggestedTip = total => Math.round(Math.max(0, Number(total) || 0) * SUGGESTED_TIP_RATE);

/** Propina pagada en un pedido: suma de las propinas de sus pagos realizados. */
export const orderTip = order => (order?.payments || [])
  .filter(payment => ['paid', 'completed'].includes(payment.status))
  .reduce((sum, payment) => sum + (Number(payment.tip_amount) || 0), 0);
