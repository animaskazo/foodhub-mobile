import { normalizeVariantGroups } from './productVariants';

// Use the same canonical variant groups as the product editor.
export function productPrice(product) {
  let minimum = Math.round(Number(product.base_price) || 0);
  let maximum = minimum;
  for (const group of normalizeVariantGroups(product.variant_groups || [])) {
    const prices = group.options.map(option => option.price);
    if (!group.required) prices.push(0);
    minimum += Math.min(...prices);
    maximum += Math.max(...prices);
  }
  return { price: Math.max(0, minimum), isFrom: Math.max(0, maximum) > Math.max(0, minimum) };
}
