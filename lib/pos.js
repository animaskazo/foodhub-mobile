import { normalizeVariantGroups } from './productVariants';
import { supabase } from './supabase';
import { customerFields } from './customer';
import { onlyCustomLines, orderItemTypeFields } from './customAmount';
import { cachedFetch, peekCache, invalidateCache } from './cache';
import { DISCOUNT_COLUMNS, discountInfoOf } from './discounts';
import { couponBaseOf, lineDiscountColumns } from './cart';
import { invalidateOrdersCache, peekMyStore } from './store';

const PRODUCTS_TTL = 5 * 60 * 1000; // el catálogo cambia poco
const CATEGORIES_TTL = 10 * 60 * 1000; // las categorías cambian menos aún

const productsKey = (organizationId) => `products:v4:${organizationId}`;
const categoriesKey = (organizationId) => `categories:${organizationId}`;

// Productos disponibles del local (venta básica: sin variantes ni combos).
// Cacheados: el tab Vender abre al instante en la 2ª visita.
export async function getAvailableProducts(organizationId, options = {}) {
  return cachedFetch(
    productsKey(organizationId),
    async () => {
      const { data, error } = await supabase
        .from('products')
        .select(`id, name, description, base_price, ${DISCOUNT_COLUMNS}, product_images(url, is_primary, sort_order), product_categories(category_id, categories(is_active, ${DISCOUNT_COLUMNS}))`)
        .eq('organization_id', organizationId)
        .eq('status', 'available')
        .order('name');
      if (error) throw error;
      return (data || []).map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description || null,
        price: Math.round(Number(p.base_price) || 0),
        image: [...(p.product_images || [])].sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary) || (a.sort_order || 0) - (b.sort_order || 0))[0]?.url || null,
        categoryIds: (p.product_categories || []).map((r) => r.category_id),
        discount: discountInfoOf(p),
        discountCategories: (p.product_categories || []).map((r) => discountInfoOf(r.categories)).filter(Boolean),
      }));
    },
    { ttl: PRODUCTS_TTL, forceRefresh: options.forceRefresh }
  );
}

// Opciones del producto para el detalle (variantes + extras).
// - variantes: variant_groups + variant_options (single-select por grupo)
// - extras: product_ingredients(is_extra) + ingredients (multi-select)
// Cacheado por producto: abrir el detalle la 2ª vez es instantáneo.
const optionsKey = (productId) => `product-options:v3:${productId}`;
const OPTIONS_TTL = 5 * 60 * 1000;

export async function getProductOptions(productId, options = {}) {
  if (!productId) return { groups: [], extras: [] };
  return cachedFetch(
    optionsKey(productId),
    async () => {
      const [{ data: groupsData, error: groupsError }, { data: extraRows, error: extrasError }] =
        await Promise.all([
          supabase
            .from('variant_groups')
            .select('id, name, is_required, sort_order, created_at, variant_options(id, name, price_modifier, is_active, sort_order, created_at)')
            .eq('product_id', productId)
            .order('sort_order', { ascending: true }),
          supabase
            .from('product_ingredients')
            .select('ingredient_id, ingredients(id, name, price, is_active)')
            .eq('product_id', productId)
            .eq('is_extra', true),
        ]);
      if (groupsError) throw groupsError;
      if (extrasError) throw extrasError;

      const groups = normalizeVariantGroups(groupsData || []);

      const extras = (extraRows || [])
        .map((r) => r.ingredients)
        .filter((ing) => ing && ing.is_active !== false)
        .map((ing) => ({
          id: ing.id,
          name: ing.name,
          price: Math.round(Number(ing.price) || 0),
        }))
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

      return { groups, extras };
    },
    { ttl: OPTIONS_TTL, forceRefresh: options.forceRefresh }
  );
}

/** Lectura síncrona del último detalle conocido (para pintar sin spinner). */
export function peekProductOptions(productId) {
  if (!productId) return null;
  return peekCache(optionsKey(productId));
}

// Cupones del local (tabla coupons: percentage | fixed).
// eligible: parte sin descuento de producto/categoría (el cupón no se combina con ellos).
// La compra mínima se mide contra el total completo, como en la web.
export function calcCouponDiscount(coupon, total, eligible = total) {
  if (!coupon) return 0;
  const full = Math.round(Number(total) || 0);
  const t = Math.round(Number(eligible) || 0);
  if (t <= 0 || full < Number(coupon.min_total || 0)) return 0;
  if (coupon.type === 'percentage') {
    return Math.min(t, Math.round((t * Number(coupon.value || 0)) / 100));
  }
  return Math.min(t, Math.round(Number(coupon.value) || 0));
}

// Valida un código contra los cupones del local y devuelve el cupón
// aplicable al total actual. Lanza mensaje listo para mostrar.
export async function validateCoupon(organizationId, code, linesTotal, eligibleTotal = linesTotal) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) throw new Error('Escribe un código.');
  const total = Math.round(Number(linesTotal) || 0);
  const { data, error } = await supabase
    .from('coupons')
    .select('id, code, type, value, min_total, max_uses, used_count, expires_at, is_active')
    .eq('organization_id', organizationId)
    .ilike('code', clean)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.is_active === false) throw new Error('Cupón no válido.');
  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    throw new Error('Cupón vencido.');
  }
  if (data.max_uses != null && Number(data.used_count || 0) >= Number(data.max_uses)) {
    throw new Error('Cupón agotado.');
  }
  if (Number(data.min_total || 0) > total) {
    throw new Error(`Requiere compra mínima de ${data.min_total}.`);
  }
  if (!(Math.round(Number(eligibleTotal) || 0) > 0)) throw new Error('Este cupón no aplica a productos con descuento.');
  const discount = calcCouponDiscount(data, total, eligibleTotal);
  if (discount <= 0) throw new Error('Cupón sin descuento aplicable.');
  return {
    id: data.id,
    code: data.code,
    type: data.type,
    value: Number(data.value) || 0,
    min_total: Number(data.min_total) || 0,
  };
}

/** Último catálogo conocido (cualquier local) para pintar al instante. */
export function peekAvailableProducts(organizationId) {
  if (organizationId) return peekCache(productsKey(organizationId));
  return null;
}

/** Mapa nombre normalizado -> imagen del catálogo cacheado. */
export function peekProductImageMap(organizationId) {
  const list = (organizationId && peekCache(productsKey(organizationId))) || [];
  const map = new Map();
  for (const p of list) {
    if (p?.name && p?.image) {
      map.set(String(p.name).trim().toLowerCase(), p.image);
    }
  }
  return map;
}

/**
 * Imagen de un producto desde el catálogo cacheado.
 * Los pedidos solo traen `product_name` (sin product_id ni imagen),
 * así que se resuelve por nombre normalizado. Retorna null si el
 * catálogo aún no está en caché (p. ej. tab Vender sin abrir).
 */
export function findCachedProductImage(productName) {
  if (!productName) return null;
  try {
    const s = peekMyStore();
    const orgId = s?.org?.id;
    if (!orgId) return null;
    const key = String(productName).trim().toLowerCase();
    return peekProductImageMap(orgId).get(key) || null;
  } catch {
    return null;
  }
}

export function invalidateProductsCache() {
  return invalidateCache('products:');
}

// Categorías visibles en el POS (tabs superiores del tab Vender).
export async function getCategories(organizationId, options = {}) {
  return cachedFetch(
    categoriesKey(organizationId),
    async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('id, name, sort_order')
        .eq('organization_id', organizationId)
        .eq('is_active', true)
        .eq('show_in_pos', true)
        .order('sort_order')
        .order('name');
      if (error) throw error;
      return data || [];
    },
    { ttl: CATEGORIES_TTL, forceRefresh: options.forceRefresh }
  );
}

/** Últimas categorías conocidas para pintar los tabs al instante. */
export function peekCategories(organizationId) {
  if (organizationId) return peekCache(categoriesKey(organizationId));
  return null;
}

export function invalidateCategoriesCache() {
  invalidateCache('categories:');
}

// Mesas del salón y sus importes abiertos, igual que en el POS web.
export async function getPosTables(branchId) {
  if (!branchId) return [];
  const { data, error } = await supabase.from('restaurant_tables')
    .select('id, name, status, zone_id, orders(id, total, status, created_at, payments(status))')
    .eq('branch_id', branchId).eq('is_active', true);
  if (error) throw error;
  const openStatuses = ['pending', 'confirmed', 'preparing', 'ready'];
  return (data || []).map(table => {
    const openOrders = (table.orders || []).filter(order =>
      openStatuses.includes(order.status) && !(order.payments || []).some(p => ['paid', 'completed'].includes(p.status))
    );
    // Momento en que se abrió la cuenta: el pedido abierto más antiguo.
    const openedAt = openOrders.reduce((oldest, order) =>
      order.created_at && (!oldest || order.created_at < oldest) ? order.created_at : oldest, null);
    return { ...table, openOrders, openedAt, total: openOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0) };
  // Orden natural: "Mesa 2" antes que "Mesa 10".
  }).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es', { numeric: true, sensitivity: 'base' }));
}

export async function getPosTableZones(branchId) {
  if (!branchId) return [];
  const { data, error } = await supabase.from('table_zones')
    .select('id, name, sort_order').eq('branch_id', branchId).eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function getOpenPosOrdersForTable(tableId) {
  if (!tableId) return [];
  const { data, error } = await supabase.from('orders').select(`
    id, order_number, status, total, subtotal, tax_amount, discount_amount, created_at,
    payments(id, status, amount),
    order_items(id, parent_item_id, product_id, product_name, quantity, unit_price, item_type, discount_amount, discount_source,
      order_item_variants(variant_group_id, variant_option_id, variant_group_name, variant_option_name, price_modifier),
      order_item_ingredients(ingredient_id, ingredient_name, price),
      products(product_images(url)))
  `).eq('table_id', tableId).in('status', ['pending', 'confirmed', 'preparing', 'ready'])
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).filter(order => !(order.payments || []).some(p => ['paid', 'completed'].includes(p.status)));
}

// Append only the unsaved quantities to the canonical open table order.
export async function appendPosItemsToOrder(orderId, items, taxRate = 0.19) {
  if (!orderId || !items?.length) return;
  const { data: current, error: readError } = await supabase.from('orders')
    .select('total, subtotal, tax_amount').eq('id', orderId).single();
  if (readError) throw readError;
  let addTotal = 0;
  for (const item of items) {
    const qty = Math.max(1, Math.round(Number(item.qty) || 1));
    const unit = Math.max(0, Math.round(Number(item.price) || 0));
    const { data: inserted, error } = await supabase.from('order_items').insert({
      order_id: orderId, ...orderItemTypeFields(item), product_name: item.name,
      quantity: qty, unit_price: unit, total_price: unit * qty, ...lineDiscountColumns(item, qty),
    }).select('id').single();
    if (error) throw error;
    addTotal += unit * qty;
    const variants = (item.selection?.variants || []).filter(v => v.optionId).map(v => ({
      order_item_id: inserted.id, variant_group_id: v.groupId || null, variant_option_id: v.optionId,
      variant_group_name: v.groupName || 'Opciones', variant_option_name: v.optionName || '', price_modifier: v.price || 0,
    }));
    const extras = (item.selection?.extras || []).filter(e => e.id).map(e => ({
      order_item_id: inserted.id, ingredient_id: e.id, ingredient_name: e.name || '', price: e.price || 0,
    }));
    if (variants.length) { const result = await supabase.from('order_item_variants').insert(variants); if (result.error) throw result.error; }
    if (extras.length) { const result = await supabase.from('order_item_ingredients').insert(extras); if (result.error) throw result.error; }
  }
  const total = Number(current.total || 0) + addTotal;
  const subtotal = Math.round(total / (1 + taxRate));
  const { error } = await supabase.from('orders').update({ total, subtotal, tax_amount: total - subtotal }).eq('id', orderId);
  if (error) throw error;
  invalidateOrdersCache();
}

// La propina de la cuenta se registra en el pago del primer pedido.
// Revalida un cupón contra el total al momento de cobrar. Devuelve el descuento.
async function revalidateCoupon(coupon, base, eligible = base) {
  if (!coupon?.id) return { couponId: null, discount: 0 };
  const { data: fresh, error } = await supabase
    .from('coupons')
    .select('id, code, type, value, min_total, max_uses, used_count, expires_at, is_active')
    .eq('id', coupon.id)
    .maybeSingle();
  if (error) throw error;
  if (!fresh || fresh.is_active === false) throw new Error('El cupón ya no es válido.');
  if (fresh.expires_at && new Date(fresh.expires_at) < new Date()) throw new Error('El cupón venció.');
  if (fresh.max_uses != null && Number(fresh.used_count || 0) >= Number(fresh.max_uses)) throw new Error('El cupón se agotó.');
  if (Number(fresh.min_total || 0) > base) throw new Error('El pedido ya no alcanza el mínimo del cupón.');
  if (!(eligible > 0)) throw new Error('El cupón no aplica a productos con descuento.');
  return { couponId: fresh.id, discount: calcCouponDiscount(fresh, base, eligible) };
}

// Suma un uso al cupón (best-effort: no bloquea el cobro).
function countCouponUse(couponId) {
  if (!couponId) return;
  supabase.from('coupons').select('used_count').eq('id', couponId).maybeSingle()
    .then(({ data }) => {
      if (!data) return;
      supabase.from('coupons').update({ used_count: Number(data.used_count || 0) + 1 }).eq('id', couponId).then(() => {});
    })
    .catch(() => {});
}

/** Parte de la cuenta de mesa sin descuento de producto/categoría (base del cupón). */
export function tableCouponBase(orders) {
  return (orders || []).reduce((sum, order) => sum + (order.order_items || [])
    .filter(item => !item.parent_item_id && !(Number(item.discount_amount) > 0))
    .reduce((acc, item) => acc + Math.round(Number(item.unit_price) || 0) * Math.max(1, Number(item.quantity) || 1), 0), 0);
}

// Reparte el descuento de la cuenta entre sus pedidos, del primero al último,
// sin dejar ninguno bajo cero. Pura: se prueba con node --test.
export function splitDiscount(orders, discount) {
  let left = Math.max(0, Math.round(Number(discount) || 0));
  return (orders || []).map(order => {
    const total = Math.max(0, Math.round(Number(order.total) || 0));
    const off = Math.min(total, left);
    left -= off;
    return { ...order, discount: off, total: total - off };
  });
}

// Cobra la cuenta de una mesa. coupon: cupón aplicado a toda la cuenta (opcional);
// se revalida contra el total y su descuento queda en los pedidos (discount_amount,
// coupon_id), igual que en la venta directa. Devuelve el total cobrado (sin propina).
export async function payOpenPosTableOrders(orders, paymentMethod, tip = 0, coupon = null) {
  const paidAt = new Date().toISOString();
  const tipAmount = Math.max(0, Math.round(Number(tip) || 0));
  const base = (orders || []).reduce((sum, order) => sum + Math.max(0, Number(order.total) || 0), 0);
  const { couponId, discount } = await revalidateCoupon(coupon, base, tableCouponBase(orders));
  const charged = splitDiscount(orders, discount);
  for (const order of charged) {
    if (!order.discount) continue;
    // Mantiene la proporción neto/IVA del pedido al bajar su total.
    const ratio = Number(order.subtotal) > 0 && Number(order.total) + order.discount > 0
      ? Number(order.subtotal) / (Number(order.total) + order.discount) : 1 / 1.19;
    const subtotal = Math.round(order.total * ratio);
    const { error } = await supabase.from('orders').update({
      total: order.total, subtotal, tax_amount: order.total - subtotal,
      discount_amount: Math.round(Number(order.discount_amount) || 0) + order.discount, coupon_id: couponId,
    }).eq('id', order.id);
    if (error) throw error;
  }
  countCouponUse(couponId);
  for (const [index, order] of charged.entries()) {
    const { error } = await supabase.from('payments').insert({
      order_id: order.id, method: ['cash', 'card', 'transfer'].includes(paymentMethod) ? paymentMethod : 'cash',
      status: 'paid', amount: order.total, paid_at: paidAt,
      tip_amount: index === 0 ? tipAmount : 0,
      // Misma marca que la venta directa: habilita el comprobante y "Venta confirmada".
      payment_details: { source: 'mobile_pos_v2' },
    });
    if (error) throw error;
  }
  invalidateOrdersCache();
  return { total: base - discount, discount };
}

// Crea orden de mostrador pagada (flujo mínimo del POS web).
// items: [{ id_boilerplate(productId o id compuesto), productId?, name, price (unitario final), qty, selection?: { variants: [{groupId, groupName, optionId, optionName, price}], extras: [{id, name, price}] } }]
// coupon: { id, code, type, value } | null (se revalida al cobrar).
// tableId: asocia el pedido a una mesa (fuerza consumo en local).
// keepOpen: deja la cuenta abierta (pedido 'pending', sin registrar pago).
export async function createPosOrder({ items, paymentMethod, taxRate = 0.19, coupon = null, dispatch = 'pickup', customer = {}, tableId = null, keepOpen = false }) {
  const effectiveDispatch = tableId ? 'local' : dispatch;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('No hay sesión activa.');

  const { data: staffData, error: staffError } = await supabase
    .from('staff')
    .select('organization_id')
    .eq('id', session.user.id)
    .single();
  if (staffError || !staffData) throw new Error('Usuario sin local asignado.');
  const organizationId = staffData.organization_id;

  const { data: branchData, error: branchError } = await supabase
    .from('branches')
    .select('id')
    .eq('organization_id', organizationId)
    .limit(1)
    .single();
  if (branchError || !branchData) throw new Error('Local sin sucursal.');

  // Se normaliza primero (qty ≥ 1, precio ≥ 0) y el total sale de
  // esos valores, para que cabecera y líneas siempre cuadren.
  const normalized = (items || []).map((it) => ({
    source: it,
    qty: Math.max(1, Math.round(Number(it.qty) || 1)),
    unit: Math.max(0, Math.round(Number(it.price) || 0)),
  }));
  const linesTotal = normalized.reduce((acc, n) => acc + n.unit * n.qty, 0);

  // El cupón se revalida al cobrar: pudo vencer o quedar bajo el mínimo.
  const eligible = couponBaseOf(normalized.map(n => ({ ...n.source, price: n.unit, qty: n.qty })));
  const { couponId, discount } = await revalidateCoupon(coupon, linesTotal, eligible);

  const total = Math.max(0, linesTotal - discount);
  const subtotal = Math.round(total / (1 + taxRate));
  const tax = total - subtotal;

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert([
      {
        organization_id: organizationId,
        branch_id: branchData.id,
        table_id: tableId,
        order_type: effectiveDispatch === 'local' ? 'table' : 'pickup',
        delivery_type: effectiveDispatch,
        // Una venta solo con montos libres no tiene nada que preparar (igual que el POS web).
        status: keepOpen ? 'pending' : onlyCustomLines(items || []) ? 'ready' : 'confirmed',
        subtotal,
        tax_amount: tax,
        total,
        discount_amount: discount,
        coupon_id: couponId,
        ...customerFields(customer),
      },
    ])
    .select('id, order_number, total')
    .single();
  if (orderError) throw orderError;

  countCouponUse(couponId);

  const rows = normalized.map((n) => {
    const it = n.source;
    return {
      order_id: order.id,
      // Producto (clave compuesta → product_id real) o monto libre (sin producto, no pasa por cocina).
      ...orderItemTypeFields(it),
      product_name: it.name,
      quantity: n.qty,
      unit_price: n.unit,
      total_price: n.unit * n.qty,
      ...lineDiscountColumns(it, n.qty),
    };
  });
  // Inserción secuencial (no bulk): garantiza que insertedItems[i]
  // corresponde a items[i] para colgar variantes/extras en la fila correcta.
  const insertedItems = [];
  for (const r of rows) {
    const { data: inserted, error: itemError } = await supabase
      .from('order_items')
      .insert([r])
      .select('id')
      .single();
    if (itemError) throw itemError;
    insertedItems.push(inserted);
  }

  // Variantes y extras elegidos en el detalle: van a sus tablas hijas.
  // Best-effort: si falla el detalle, el pedido ya quedó cobrado.
  try {
    const variantRows = [];
    const ingredientRows = [];
    (insertedItems || []).forEach((row, idx) => {
      const sel = normalized[idx]?.source?.selection;
      if (!sel) return;
      (sel.variants || []).forEach((v) => {
        if (!v?.optionId) return;
        variantRows.push({
          order_item_id: row.id,
          variant_group_id: v.groupId,
          variant_option_id: v.optionId,
          variant_group_name: v.groupName || null,
          variant_option_name: v.optionName || null,
          price_modifier: v.price || 0,
        });
      });
      (sel.extras || []).forEach((e) => {
        if (!e?.id) return;
        ingredientRows.push({
          order_item_id: row.id,
          ingredient_id: e.id,
          ingredient_name: e.name || null,
          price: e.price || 0,
        });
      });
    });
    if (variantRows.length > 0) {
      const { error: vError } = await supabase.from('order_item_variants').insert(variantRows);
      if (vError) throw vError;
    }
    if (ingredientRows.length > 0) {
      const { error: iError } = await supabase.from('order_item_ingredients').insert(ingredientRows);
      if (iError) throw iError;
    }
  } catch (detailError) {
    console.warn('No se pudo guardar el detalle de variantes/extras:', detailError?.message || detailError);
  }

  if (!keepOpen) {
  const { error: paymentError } = await supabase.from('payments').insert([
    {
      order_id: order.id,
      method: ['cash', 'card', 'transfer'].includes(paymentMethod)
        ? paymentMethod
        : 'cash',
      status: 'paid',
      amount: total,
      payment_details: { source: 'mobile_pos_v2' },
      paid_at: new Date().toISOString(),
    },
  ]);
  if (paymentError) throw paymentError;
  }

  // El nuevo pedido debe verse en Resumen/Ventas sin pull-to-refresh.
  invalidateOrdersCache();

  return order;
}
