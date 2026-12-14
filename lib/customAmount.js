// Monto libre en el POS: una línea del carrito sin producto del catálogo.
// Igual que el POS web (src/utils/customAmount.js): se guarda en order_items con
// product_id = null, item_type = 'custom' y status = 'ready' (no pasa por cocina ni descuenta stock).
// Se puede desactivar en organizations.settings.allow_custom_amount (web: Configuración → Caja y turnos).

export const CUSTOM_AMOUNT_NAME = 'Monto libre';
export const CUSTOM_AMOUNT_MAX_DIGITS = 8; // hasta $99.999.999
export const CUSTOM_AMOUNT_DESCRIPTION_MAX = 60;

export const isCustomLine = line => line?.type === 'custom';

export const allowsCustomAmount = settings => settings?.allow_custom_amount !== false;

let serial = 0;
const newKey = () => `custom-${Date.now().toString(36)}-${(++serial).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Línea de carrito para un monto libre. `key` se conserva al editar una línea existente. */
export function makeCustomLine({ amount, description, qty = 1, key = newKey() }) {
  const price = Math.max(0, Math.round(Number(amount) || 0));
  const name = String(description || '').trim().slice(0, CUSTOM_AMOUNT_DESCRIPTION_MAX) || CUSTOM_AMOUNT_NAME;
  return {
    key, id: key, productId: null, type: 'custom', name, image: null,
    price, basePrice: price, qty, selection: null, variantLabel: null, extrasLabel: null,
  };
}

/** Línea guardada en una cuenta de mesa (fila de order_items con item_type = 'custom'). */
export function customLineFromOrderItem(item, orderId) {
  const qty = Math.max(1, Math.round(Number(item.quantity) || 1));
  return { ...makeCustomLine({ amount: item.unit_price, description: item.product_name, qty, key: `saved-${item.id}` }), savedQty: qty, orderId };
}

/** Campos de order_items según el tipo de línea. */
export function orderItemTypeFields(line) {
  if (isCustomLine(line)) return { product_id: null, item_type: 'custom', status: 'ready' };
  const rawId = line.productId || line.id || '';
  return { product_id: String(rawId).includes('|') ? String(rawId).split('|')[0] : rawId };
}

/** Una venta solo con montos libres no tiene nada que preparar. */
export const onlyCustomLines = lines => lines.length > 0 && lines.every(isCustomLine);

/** Teclado del monto: agrega una tecla ('0'-'9', '00') o borra ('back'). */
export function appendAmountKey(digits, key) {
  if (key === 'back') return digits.slice(0, -1);
  const next = (digits + key).replace(/^0+/, '');
  return next.length > CUSTOM_AMOUNT_MAX_DIGITS ? digits : next;
}
