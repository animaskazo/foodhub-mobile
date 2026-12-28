// Descuentos por producto y por categoría. Fuente única de la regla en JS, idéntica en la web
// (src/utils/discounts.js) y en la app móvil (lib/discounts.js), y espejo de la función SQL
// public.discounted_unit_price (migración 20261228120000_product_category_discounts.sql).
// Si cambias algo aquí, cámbialo en los tres lugares.
//
// - Porcentaje (1–100) o monto fijo en pesos; interruptor, fechas opcionales [inicio, fin) y canales.
// - Manda el descuento del producto; si no tiene uno vigente, el de su categoría (el que más rebaja).
// - Se aplica al precio unitario con variante, sin extras. Nunca baja de $0. Pesos enteros.
// - Cupones: solo descuentan sobre las líneas sin descuento de producto/categoría.

export const DISCOUNT_CHANNELS = ['pos', 'online', 'whatsapp'];
export const DISCOUNT_CHANNEL_LABELS = { pos: 'POS', online: 'Online', whatsapp: 'WhatsApp' };

const toDate = value => (value instanceof Date ? value : value ? new Date(value) : null);

export function isDiscountLive(item, channel, now = new Date()) {
  if (!item || !item.discount_active) return false;
  if (item.discount_type !== 'percentage' && item.discount_type !== 'fixed') return false;
  if (!(Number(item.discount_value) > 0)) return false;
  const at = toDate(now).getTime();
  const starts = toDate(item.discount_starts_at);
  const ends = toDate(item.discount_ends_at);
  if (starts && at < starts.getTime()) return false;
  if (ends && at >= ends.getTime()) return false;
  return (item.discount_channels || []).includes(channel);
}

export function discountAmountFor(type, value, unitPrice) {
  const price = Math.round(Number(unitPrice) || 0);
  if (price <= 0) return 0;
  if (type === 'percentage') return Math.min(Math.round(price * Math.min(Number(value) || 0, 100) / 100), price);
  if (type === 'fixed') return Math.min(Math.round(Number(value) || 0), price);
  return 0;
}

/**
 * Precio unitario final.
 * @param product   { discount_* } del producto
 * @param categories [{ is_active, discount_* }] categorías del producto
 * @param unitPrice precio con variante, sin extras
 * @returns { finalUnitPrice, discountAmount, source: 'product' | 'category' | null }
 */
export function resolveDiscount({ product, categories = [], unitPrice, channel, now = new Date() }) {
  const price = Math.round(Number(unitPrice) || 0);
  let amount = 0;
  let source = null;
  if (isDiscountLive(product, channel, now)) {
    amount = discountAmountFor(product.discount_type, product.discount_value, price);
    source = 'product';
  } else {
    for (const category of categories) {
      if (category?.is_active === false || !isDiscountLive(category, channel, now)) continue;
      const candidate = discountAmountFor(category.discount_type, category.discount_value, price);
      if (candidate > amount) { amount = candidate; source = 'category'; }
    }
  }
  if (amount <= 0) source = null;
  return { finalUnitPrice: price - amount, discountAmount: amount, source };
}

/** Total sobre el que puede descontar un cupón: líneas sin descuento de producto/categoría. */
export function couponEligibleTotal(lines = []) {
  return lines.reduce((sum, line) => (Number(line.discountAmount ?? line.discount_amount) > 0
    ? sum : sum + Math.round(Number(line.lineTotal ?? line.total_price) || 0)), 0);
}

export function discountLabel(item) {
  if (!item?.discount_type || !(Number(item.discount_value) > 0)) return '';
  if (item.discount_type === 'percentage') return `-${Math.round(Number(item.discount_value))}%`;
  return `-$${Math.round(Number(item.discount_value)).toLocaleString('es-CL')}`;
}

export function emptyDiscountForm() {
  return { discount_active: false, discount_type: 'percentage', discount_value: '', discount_starts_at: null, discount_ends_at: null, discount_channels: [...DISCOUNT_CHANNELS] };
}

/** Mensaje de error o '' si se puede guardar. Apagado siempre es válido. */
export function validateDiscountForm(form) {
  if (!form?.discount_active) return '';
  const value = Number(form.discount_value);
  if (form.discount_type !== 'percentage' && form.discount_type !== 'fixed') return 'Elige porcentaje o monto.';
  if (!(value > 0)) return 'Escribe un descuento mayor a 0.';
  if (form.discount_type === 'percentage' && value > 100) return 'El porcentaje no puede pasar de 100.';
  if (form.discount_type === 'percentage' && !Number.isInteger(value)) return 'Usa un porcentaje entero.';
  if (!form.discount_channels?.length) return 'Elige al menos un canal.';
  const starts = toDate(form.discount_starts_at);
  const ends = toDate(form.discount_ends_at);
  if (starts && ends && ends <= starts) return 'La fecha de término debe ser posterior al inicio.';
  return '';
}

/** Columnas para guardar en products/categories. Apagado conserva la configuración para volver a encenderlo. */
export function discountPayload(form) {
  const active = !!form?.discount_active;
  const type = form?.discount_type === 'fixed' ? 'fixed' : 'percentage';
  const value = Math.round(Number(form?.discount_value) || 0);
  const iso = value => (toDate(value) ? toDate(value).toISOString() : null);
  return {
    discount_active: active && value > 0,
    discount_type: value > 0 ? type : null,
    discount_value: value,
    discount_starts_at: iso(form?.discount_starts_at),
    discount_ends_at: iso(form?.discount_ends_at),
    discount_channels: DISCOUNT_CHANNELS.filter(c => (form?.discount_channels || []).includes(c)),
  };
}
