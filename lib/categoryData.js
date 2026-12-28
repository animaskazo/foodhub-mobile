import { supabase } from './supabase';
import { getMyStore } from './store';
import { cachedFetch, invalidateCache, peekCache } from './cache';
import { invalidateCategoriesCache } from './pos';
import { categoryPayload, nextSortOrder, sortCategories } from './categories';
import { DISCOUNT_COLUMNS, discountPayload } from './discounts';

// Columnas que la pantalla de categorías necesita (incluye el descuento).
const COLUMNS = `id, name, is_active, sort_order, show_in_pos, show_online, show_in_whatsapp, ${DISCOUNT_COLUMNS}`;
const payloadOf = form => ({ ...categoryPayload(form), ...(form?.discount ? discountPayload(form.discount) : {}) });

// Gestión de categorías (admin). Mismas consultas que catalogService de la web.
const key = orgId => `category-admin:${orgId}`;

export function peekAdminCategories(orgId) {
  return orgId ? peekCache(key(orgId)) : null;
}

export async function getAdminCategories(options = {}) {
  const { org } = await getMyStore();
  return cachedFetch(key(org.id), async () => {
    let rows;
    try {
      const { data, error } = await supabase.from('categories')
        .select(`${COLUMNS}, product_categories(product_id)`)
        .eq('organization_id', org.id)
        .order('sort_order')
        .order('name');
      if (error) throw error;
      rows = data || [];
    } catch {
      throw new Error('No se pudieron cargar las categorías.');
    }
    return sortCategories(rows.map(({ product_categories: links, ...c }) => ({ ...c, product_count: links?.length || 0 })));
  }, { ttl: 30000, persist: false, forceRefresh: options.forceRefresh });
}

// Productos, POS y el propio listado leen categorías: todos deben ver el cambio al volver.
function invalidateAll() {
  invalidateCache('category-admin:');
  invalidateCache('product-management-categories:');
  invalidateCategoriesCache();
}

export async function createCategory(form) {
  const { org } = await getMyStore();
  let sortOrder = 0;
  try {
    const { data, error } = await supabase.from('categories').select('sort_order')
      .eq('organization_id', org.id).order('sort_order', { ascending: false }).limit(1);
    if (error) throw error;
    sortOrder = nextSortOrder(data || []);
  } catch {
    throw new Error('No se pudo preparar la categoría. Intenta otra vez.');
  }
  let created;
  try {
    const { data, error } = await supabase.from('categories')
      .insert({ organization_id: org.id, ...payloadOf(form), is_active: true, sort_order: sortOrder })
      .select(COLUMNS).single();
    if (error) throw error;
    created = { ...data, product_count: 0 };
  } catch {
    throw new Error('No se pudo crear la categoría.');
  }
  invalidateAll();
  return created;
}

export async function updateCategory(id, form) {
  const { org } = await getMyStore();
  let updated;
  try {
    const { data, error } = await supabase.from('categories').update(payloadOf(form))
      .eq('id', id).eq('organization_id', org.id)
      .select(COLUMNS).single();
    if (error) throw error;
    updated = data;
  } catch {
    throw new Error('No se pudieron guardar los cambios.');
  }
  invalidateAll();
  return updated;
}

export async function setCategoryActive(id, isActive) {
  const { org } = await getMyStore();
  try {
    const { data, error } = await supabase.from('categories').update({ is_active: isActive })
      .eq('id', id).eq('organization_id', org.id).select('id, is_active').single();
    if (error) throw error;
    if (data?.is_active !== isActive) throw new Error('mismatch');
  } catch {
    throw new Error(isActive ? 'No se pudo encender la categoría.' : 'No se pudo apagar la categoría.');
  }
  invalidateAll();
}
