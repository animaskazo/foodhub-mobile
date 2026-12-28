// Reglas de las categorías del catálogo, iguales a las del panel web (Catálogo → Categorías):
// - Nombre obligatorio. Una categoría nueva se crea encendida y al final del orden.
// - Tres canales independientes (POS, tienda online, agente de WhatsApp), encendidos por defecto.
// - «Apagar» es el interruptor global (`is_active`): la oculta en todos los canales sin borrarla.
// Sin dependencias de React Native para poder probarlo con node --test.

export const CATEGORY_NAME_MAX = 60;

export const CATEGORY_CHANNELS = [
  { key: 'show_in_pos', short: 'POS', title: 'Presencial / Retiro (POS)', description: 'Mostrar categoría y sus productos en el Punto de Venta' },
  { key: 'show_online', short: 'Online', title: 'Tienda Online (eCommerce)', description: 'Mostrar categoría y sus productos en la tienda web' },
  { key: 'show_in_whatsapp', short: 'WhatsApp', title: 'Agente de WhatsApp', description: 'Hacer disponibles los productos de esta categoría vía WhatsApp' },
];

export function emptyCategoryForm() {
  return { name: '', show_in_pos: true, show_online: true, show_in_whatsapp: true };
}

// Un canal sin valor guardado cuenta como encendido (la web hace `!== false`).
export function categoryFormOf(category) {
  if (!category) return emptyCategoryForm();
  const form = { name: category.name || '' };
  for (const { key } of CATEGORY_CHANNELS) form[key] = category[key] !== false;
  return form;
}

export function categoryPayload(form) {
  const payload = { name: String(form?.name || '').trim().replace(/\s+/g, ' ') };
  for (const { key } of CATEGORY_CHANNELS) payload[key] = form?.[key] !== false;
  return payload;
}

const normalize = name => String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');

/** Mensaje para mostrar bajo el campo, o '' si se puede guardar. */
export function validateCategoryForm(form, categories = [], editingId = null) {
  const name = categoryPayload(form).name;
  if (!name) return 'Escribe el nombre de la categoría.';
  if (name.length > CATEGORY_NAME_MAX) return `Usa como máximo ${CATEGORY_NAME_MAX} caracteres.`;
  const taken = categories.some(c => c.id !== editingId && normalize(c.name) === normalize(name));
  if (taken) return 'Ya existe una categoría con ese nombre.';
  return '';
}

export function categoryFormChanged(form, initial) {
  const a = categoryPayload(form);
  const b = categoryPayload(initial);
  return Object.keys(a).some(key => a[key] !== b[key]);
}

/** Las nuevas van al final, como en la web. */
export function nextSortOrder(categories = []) {
  const orders = categories.map(c => c.sort_order).filter(Number.isFinite);
  return (orders.length ? Math.max(...orders) : -1) + 1;
}

export function sortCategories(categories = []) {
  return [...categories].sort((a, b) =>
    (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name || '').localeCompare(String(b.name || ''), 'es'));
}

/** «12 productos · POS · Online» / «Apagada · 3 productos». */
export function categorySummary(category) {
  const count = Number(category?.product_count) || 0;
  const products = `${count} ${count === 1 ? 'producto' : 'productos'}`;
  if (category?.is_active === false) return `Apagada · ${products}`;
  const channels = CATEGORY_CHANNELS.filter(({ key }) => category?.[key] !== false).map(({ short }) => short);
  return [products, channels.length ? channels.join(' · ') : 'Sin canales'].join(' · ');
}
