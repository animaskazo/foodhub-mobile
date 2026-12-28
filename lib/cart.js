import { resolveDiscount } from './discounts.js';

// Descuento de producto/categoría del POS: sobre el precio con variantes; los extras van completos.
// La línea guarda el precio de lista y el descuento por unidad para registrarlos en el pedido.
export function makeCartLine(product, qty = 1, selection = null, now = new Date()) {
  const variants = [...(selection?.variants || [])].sort((a, b) => String(a.groupId).localeCompare(String(b.groupId)));
  const extras = [...(selection?.extras || [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const withVariants = Math.max(0, Math.round(Number(product.price) || 0)
    + variants.reduce((sum, variant) => sum + (Number(variant.price) || 0), 0));
  const extrasTotal = extras.reduce((sum, extra) => sum + (Number(extra.price) || 0), 0);
  const { discountAmount, source } = resolveDiscount({
    product: product.discount, categories: product.discountCategories || [], unitPrice: withVariants, channel: 'pos', now,
  });
  const listPrice = Math.max(0, withVariants + extrasTotal);
  const price = Math.max(0, listPrice - discountAmount);
  const hasSelection = variants.length > 0 || extras.length > 0;
  const key = hasSelection ? `${product.id}|${variants.map(variant => variant.optionId).join(',')}|${extras.map(extra => extra.id).join(',')}` : product.id;
  return {
    key, id: key, productId: product.id, name: product.name, image: product.image,
    price, basePrice: product.price, qty,
    listPrice, discountUnit: discountAmount, discountSource: source,
    discount: product.discount || null, discountCategories: product.discountCategories || [],
    selection: hasSelection ? { variants, extras, unitPrice: price } : null,
    variantLabel: variants.map(variant => variant.optionName).join(' · ') || null,
    extrasLabel: extras.length ? `+ ${extras.map(extra => extra.name).join(', + ')}` : null,
  };
}

export function canEditCartLine(line, options) {
  return !!(options?.groups?.some(group => group.options?.length)
    || options?.extras?.length
    || line.selection?.variants?.length
    || line.selection?.extras?.length);
}

export function addCartLine(cart, product, qty = 1, selection = null) {
  return mergeCartLine(cart, makeCartLine(product, qty, selection));
}

export function editCartLine(cart, key, product, selection) {
  const previous = cart[key];
  if (!previous) return cart;
  const next = { ...cart };
  delete next[key];
  return mergeCartLine(next, makeCartLine(product, previous.qty, selection));
}

function mergeCartLine(cart, line) {
  const next = { ...cart };
  let qty = line.qty;
  for (const [key, previous] of Object.entries(cart)) {
    // Also recognize lines created before variant keys were normalized.
    const productId = previous.productId || previous.id.split('|')[0];
    const previousKey = makeCartLine({ id: productId }, previous.qty, previous.selection).key;
    if (previousKey !== line.key) continue;
    qty += previous.qty;
    delete next[key];
  }
  next[line.key] = { ...line, qty };
  return next;
}

/** Columnas de registro del descuento para order_items. */
export function lineDiscountColumns(line, qty = line?.qty || 1) {
  const unit = Math.max(0, Math.round(Number(line?.discountUnit) || 0));
  if (!unit) return { original_unit_price: null, discount_amount: 0, discount_source: null };
  return { original_unit_price: Math.round(Number(line.listPrice) || 0), discount_amount: unit * qty, discount_source: line.discountSource || null };
}

/** Total sobre el que puede descontar un cupón: líneas sin descuento de producto/categoría. */
export function couponBaseOf(lines = []) {
  return lines.reduce((sum, line) => (Number(line.discountUnit) > 0 ? sum
    : sum + Math.round(Number(line.price) || 0) * Math.max(1, Math.round(Number(line.qty) || 1))), 0);
}

/** Precio de catálogo del POS: { price, originalPrice } (originalPrice null si no hay descuento). */
export function posProductPrice(product, now = new Date()) {
  const list = Math.max(0, Math.round(Number(product?.price) || 0));
  const { discountAmount } = resolveDiscount({
    product: product?.discount, categories: product?.discountCategories || [], unitPrice: list, channel: 'pos', now,
  });
  return discountAmount ? { price: list - discountAmount, originalPrice: list } : { price: list, originalPrice: null };
}

/** Línea de un pedido guardado → datos para tachar su precio en CartSheet. */
export function savedLineDiscount(item) {
  const qty = Math.max(1, Math.round(Number(item?.quantity) || 1));
  const unit = Math.round((Number(item?.discount_amount) || 0) / qty);
  return unit > 0 ? { discountUnit: unit, listPrice: Math.round(Number(item.unit_price) || 0) + unit } : {};
}
