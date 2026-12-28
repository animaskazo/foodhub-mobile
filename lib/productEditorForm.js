import { normalizeVariantGroups } from './productVariants';
import { discountFormOf, validateDiscountForm } from './discounts';

export function productEditorDraft(product) {
  const base = Math.round(Number(product.base_price) || 0);
  return {
    name: product.name || '', price: String(base), description: product.description || '',
    status: product.status === 'available' ? 'available' : 'unavailable',
    categoryIds: (product.product_categories || []).map(row => row.category_id),
    images: [...(product.product_images || [])].sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary) || (a.sort_order || 0) - (b.sort_order || 0)).map(image => ({ id: image.id, uri: image.url })),
    video: product.video_url ? { uri: product.video_url } : null,
    discount: discountFormOf(product),
    groups: normalizeVariantGroups(product.variant_groups || []).map(group => ({
      id: group.id, name: group.name, required: group.required,
      options: group.options.map(option => ({ id: option.id, name: option.name, price: String(Math.max(0, base + option.price)) })),
    })),
  };
}
function priceValue(value, label) {
  if (!/^\d+$/.test(String(value)) || Number(value) > 1_000_000_000) throw new Error(`Ingresa un precio válido para ${label}.`);
  return Number(value);
}
export function validateProductDraft(draft) {
  if (!draft.name.trim()) throw new Error('Escribe el nombre del producto.');
  if (draft.name.trim().length > 120) throw new Error('El nombre puede tener hasta 120 caracteres.');
  const price = priceValue(draft.price, 'el producto');
  if (!['available', 'unavailable'].includes(draft.status)) throw new Error('Selecciona un estado válido.');
  const discountProblem = draft.discount ? validateDiscountForm(draft.discount) : '';
  if (discountProblem) throw new Error(discountProblem);
  const groupNames = new Set();
  for (const group of draft.groups) {
    const name = group.name.trim().toLocaleLowerCase('es');
    if (!name) throw new Error('Escribe el nombre de cada grupo de variantes.');
    if (groupNames.has(name)) throw new Error('Los grupos de variantes deben tener nombres diferentes.');
    groupNames.add(name);
    if (!group.options.length) throw new Error(`Agrega al menos una opción en ${group.name}.`);
    const names = new Set();
    for (const option of group.options) {
      const key = option.name.trim().toLocaleLowerCase('es');
      if (!key) throw new Error(`Escribe el nombre de cada variante en ${group.name}.`);
      if (names.has(key)) throw new Error(`Hay variantes repetidas en ${group.name}.`);
      names.add(key);
      priceValue(option.price, option.name);
    }
  }
  return { price };
}

export function productEditorPayload(draft, initial) {
  const { price } = validateProductDraft(draft);
  const changedVariants = draft.price !== initial.price || JSON.stringify(draft.groups) !== JSON.stringify(initial.groups);
  return {
    name: draft.name.trim(), price, description: draft.description.trim() || null, status: draft.status,
    category_ids: [...new Set(draft.categoryIds)],
    groups: changedVariants ? draft.groups.map((group, index) => ({ id: group.id, name: group.name.trim(), required: group.required, sort: index,
      options: group.options.map((option, index) => ({ id: option.id, name: option.name.trim(), modifier: Number(option.price) - price, sort: index })),
    })) : null,
  };
}
