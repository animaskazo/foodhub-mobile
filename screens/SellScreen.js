import { ACCENT_BLUE } from '../lib/colors';
import { SCREEN_BACKGROUND } from '../lib/surfaces';
import { BUTTON_RADIUS } from '../lib/buttonTheme';
import ScreenHeader from '../components/ScreenHeader';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  useWindowDimensions,
  Animated,
  Easing,
  Pressable,
  Keyboard,
  Alert,
} from 'react-native';
import { ShoppingBag, UtensilsCrossed, Lock, Calculator } from 'lucide-react-native';
import CashRegister from '../components/CashRegister';
import { useCashRegister } from '../lib/shifts';
import { canManageShifts } from '../lib/roles';
import * as Haptics from 'expo-haptics';
import PosProductCard from '../components/PosProductCard';
import PosCatalogPage from '../components/PosCatalogPage';
import { buildPosCatalog, pageAtOffset } from '../lib/posCatalog';
import { addCartLine, editCartLine, canEditCartLine } from '../lib/cart';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getMyStore, peekMyStore, fmtMoney, saleChannel } from '../lib/store';
import {
  getAvailableProducts,
  peekAvailableProducts,
  getCategories,
  peekCategories,
  createPosOrder,
  getProductOptions,
  peekProductOptions,
  validateCoupon,
  calcCouponDiscount,
  getOpenPosOrdersForTable,
  appendPosItemsToOrder,
  payOpenPosTableOrders,
  getPosTables,
} from '../lib/pos';
import { makeCartLine } from '../lib/cart';
import { allowsCustomAmount, customLineFromOrderItem, isCustomLine, makeCustomLine } from '../lib/customAmount';
import CustomAmountSheet from '../components/CustomAmountSheet';
import TablePickerSheet from '../components/TablePickerSheet';
import CartSheet from './CartSheet';
import ProductSheet from './ProductSheet';
import { router } from 'expo-router';
import CheckoutScreen from './CheckoutScreen';
import usePosDraft from '../hooks/usePosDraft';
import { SellSkeleton } from '../components/Skeleton';
import { prefetchImages } from '../components/SkeletonImage';
import SearchBar, { SearchButton } from '../components/SearchBar';
import { useReduceMotion } from '../components/PinPad';

// Búsqueda sin distinguir mayúsculas ni tildes: "cafe" encuentra "Café".
const normalizeSearch = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const METHOD_LABELS = { cash: 'Efectivo', card: 'Tarjeta', transfer: 'Transferencia' };


// Píldora de categoría. El negro y el texto blanco siguen al dedo: su intensidad sale
// directo de la posición del carrusel (hilo nativo), así que al deslizar entre
// categorías una se apaga mientras la otra se enciende, sin esperar a soltar.
function TabPill({ id, name, selected, onPress, a11yLabel, onMeasure, index, scrollX, width }) {
  const progress = width > 0 ? scrollX.interpolate({
    inputRange: [(index - 1) * width, index * width, (index + 1) * width],
    outputRange: [0, 1, 0],
    extrapolate: 'clamp',
  }) : (selected ? 1 : 0);
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={a11yLabel}
      onLayout={(e) => onMeasure(id, e.nativeEvent.layout)}
      style={styles.tab}
    >
      <Animated.View pointerEvents="none" style={[styles.tabFill, { opacity: progress }]} />
      <Text style={styles.tabText} numberOfLines={1}>{name}</Text>
      <Animated.View pointerEvents="none" style={[styles.tabLabelOn, { opacity: progress }]}>
        <Text style={[styles.tabText, styles.tabTextOn]} numberOfLines={1}>{name}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

export default function SellScreen({ active, onBack }) {
  const insets = useSafeAreaInsets();
  // Apertura y cierre de caja: si el negocio la exige, el POS queda bloqueado con la caja cerrada.
  const storeInfo = peekMyStore();
  const register = useCashRegister(storeInfo?.org?.id, active);
  const [cashOpen, setCashOpen] = useState(false);
  // El POS no tiene barra inferior: reserva solo el área segura.
  const barClearance = Math.max(insets.bottom, 16) + 12;
  // Catálogo cacheado: el tab abre al instante en la 2ª visita.
  const [products, setProducts] = useState(() => {
    const s = peekMyStore();
    return (s && peekAvailableProducts(s.org.id)) || [];
  });
  const [categories, setCategories] = useState(() => {
    const s = peekMyStore();
    return (s && peekCategories(s.org.id)) || [];
  });
  const [toolbarHeight, setToolbarHeight] = useState(() => categories.length ? 120 : 72);
  const catalogOffsets = useRef({});
  const [activeCat, setActiveCat] = useState(null); // null = Todo
  const [loading, setLoading] = useState(() => {
    const s = peekMyStore();
    return !(s && peekAvailableProducts(s.org.id));
  });
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef(null);
  // Sin LayoutAnimation (botaba la app en Release con Fabric): el cambio es inmediato.
  const animateToolbar = () => {};
  const openSearch = () => {
    if (searchOpen) { searchInputRef.current?.focus(); return; }
    animateToolbar();
    setSearchOpen(true);
  };
  const closeSearch = () => {
    animateToolbar();
    setSearch('');
    setSearchOpen(false);
  };
  const scrollKey = search.trim() ? `search:${search.trim()}` : activeCat || '__all';
  const readCatalogOffset = useCallback(key => catalogOffsets.current[key] || 0, []);
  const catalogScroll = (key) => event => {
    catalogOffsets.current[key] = Math.max(0, event.nativeEvent.contentOffset.y);
  };
  const draft = usePosDraft();
  const { cart, setCart, coupon, setCoupon, method, setMethod, table: draftTable, setTable: setDraftTable } = draft;
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [editingLine, setEditingLine] = useState(null);
  // Monto libre: null = cerrado; { line: null } = nuevo; { line } = editar esa línea.
  const [customAmount, setCustomAmount] = useState(null);
  const allowCustomAmount = allowsCustomAmount(register.settings);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dispatch, setDispatch] = useState(null);
  const [taxRate, setTaxRate] = useState(0.19);
  const [error, setError] = useState('');
  const [selectedTable, setSelectedTable] = useState(null);
  const [tableOrders, setTableOrders] = useState([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const mounted = React.useRef(false);
  const restoredDraftTable = useRef(null);
  const actionLock = useRef(false);
  const tableLoadGeneration = useRef(0);

  const load = useCallback(async () => {
    setError('');
    try {
      const { org } = await getMyStore();
      if (org.default_tax_rate != null) {
        setTaxRate(Number(org.default_tax_rate) / 100);
      }
      const [prods, cats] = await Promise.all([
        getAvailableProducts(org.id),
        getCategories(org.id).catch(() => []),
      ]);
      setProducts(prods);
      setCategories(cats);
      setActiveCat((prev) =>
        prev && !cats.some((c) => c.id === prev) ? null : prev
      );
    } catch (err) {
      setError(err.message || 'Error al cargar productos.');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    mounted.current = true;
    if (active) load();
    return () => { mounted.current = false; };
  }, [active, load]);

  const add = useCallback((product, qty = 1, selection = null) =>
    setCart(current => {
      const next = addCartLine(current, product, qty, selection);
      for (const [key, line] of Object.entries(next)) {
        if (current[key]?.savedQty != null) next[key] = { ...line, savedQty: current[key].savedQty };
        else if (line.savedQty == null) next[key] = { ...line, savedQty: 0 };
      }
      return next;
    }), [setCart]);

  const editProduct = (line) => {
    Keyboard.dismiss();
    if (isCustomLine(line)) { setCustomAmount({ line }); return; }
    const productId = line.productId || line.id.split('|')[0];
    const product = products.find(item => item.id === productId);
    setEditingLine(line);
    setSelectedProduct({ ...product, id: productId, name: line.name, image: line.image, price: line.basePrice ?? product?.price ?? line.price });
  };

  const canEditProduct = line => !line.savedQty && (isCustomLine(line) || canEditCartLine(line, peekProductOptions(line.productId || line.id.split('|')[0])));

  // Monto libre: agrega una línea nueva o reemplaza la que se edita (misma clave, misma cantidad).
  const saveCustomAmount = ({ amount, description }) => {
    const editing = customAmount?.line;
    setCart(current => {
      if (editing && current[editing.key]) {
        const line = makeCustomLine({ amount, description, qty: current[editing.key].qty, key: editing.key });
        return { ...current, [line.key]: { ...line, savedQty: current[editing.key].savedQty ?? 0 } };
      }
      const line = makeCustomLine({ amount, description });
      return { ...current, [line.key]: { ...line, savedQty: 0 } };
    });
    setCustomAmount(null);
  };
  const deleteCustomAmount = line => {
    setCart(current => { const next = { ...current }; delete next[line.key]; return next; });
    setCustomAmount(null);
  };

  const changeQty = (id, delta) =>
    setCart((c) => {
      const line = c[id];
      if (!line) return c;
      const qty = line.qty + delta;
      if (line.savedQty != null && qty < line.savedQty) return c;
      if (qty <= 0) {
        const next = { ...c };
        delete next[id];
        return next;
      }
      return { ...c, [id]: { ...line, qty } };
    });

  const lines = Object.values(cart);
  const linesTotal = lines.reduce((acc, l) => acc + l.price * l.qty, 0);
  const discount = calcCouponDiscount(coupon, linesTotal);
  const total = Math.max(0, linesTotal - discount);
  const count = lines.reduce((acc, l) => acc + l.qty, 0);
  const unsavedLines = lines.map(line => ({ ...line, qty: Math.max(0, line.qty - (line.savedQty || 0)) })).filter(line => line.qty > 0);
  const unsavedTotal = unsavedLines.reduce((sum, line) => sum + line.price * line.qty, 0);
  // Cuenta de la mesa: lo ya enviado a cocina más lo que se está agregando.
  const tableAccountTotal = tableOrders.reduce((sum, order) => sum + (Number(order.total) || 0), 0) + unsavedTotal;
  // En una mesa, el cupón se aplica a toda la cuenta.
  const checkoutDiscount = selectedTable ? calcCouponDiscount(coupon, tableAccountTotal) : discount;

  // Productos aún no enviados a cocina que acompañan el cambio de contexto.
  const carriedCart = carry => Object.fromEntries(carry.map(({ orderId, ...line }) => [line.key || line.id, { ...line, savedQty: 0 }]));

  const loadTable = async (table, carry = []) => {
    const request = ++tableLoadGeneration.current;
    setSelectedTable(table || null);
    setError('');
    restoredDraftTable.current = table?.id || null;
    setDraftTable(table ? { id: table.id, name: table.name } : null);
    setCoupon(null);
    if (!table) { setTableLoading(false); setTableOrders([]); setCart(carriedCart(carry)); return; }
    setTableLoading(true); setTableOrders([]); setCart({});
    try {
      const orders = await getOpenPosOrdersForTable(table.id);
      if (request !== tableLoadGeneration.current) return;
      const merged = {};
      for (const order of orders) for (const item of (order.order_items || []).filter(row => !row.parent_item_id)) {
        if (item.item_type === 'custom') { const line = customLineFromOrderItem(item, order.id); merged[line.key] = line; continue; }
        const variantRows = item.order_item_variants || [];
        const extraRows = item.order_item_ingredients || [];
        const variants = variantRows.map(v => ({ groupId: v.variant_group_id, optionId: v.variant_option_id, groupName: v.variant_group_name, optionName: v.variant_option_name, price: Number(v.price_modifier) || 0 }));
        const extras = extraRows.map(e => ({ id: e.ingredient_id, name: e.ingredient_name, price: Number(e.price) || 0 }));
        const basePrice = Math.max(0, Number(item.unit_price || 0) - variants.reduce((sum, v) => sum + v.price, 0) - extras.reduce((sum, e) => sum + e.price, 0));
        const product = { id: item.product_id, name: item.product_name, image: item.products?.product_images?.[0]?.url || null, price: basePrice };
        const line = makeCartLine(product, Number(item.quantity) || 1, variants.length || extras.length ? { variants, extras } : null);
        const prev = merged[line.key];
        merged[line.key] = prev
          ? { ...prev, qty: prev.qty + line.qty, savedQty: prev.savedQty + line.qty }
          : { ...line, savedQty: line.qty, orderId: order.id };
      }
      // Lo traído se suma como pendiente de enviar, sin tocar lo ya guardado.
      for (const [key, line] of Object.entries(carriedCart(carry))) {
        merged[key] = merged[key] ? { ...merged[key], qty: merged[key].qty + line.qty } : line;
      }
      setTableOrders(orders);
      setCart(merged);
    } catch (err) { if (request === tableLoadGeneration.current) setError(err.message || 'No se pudo abrir la cuenta de esta mesa.'); }
    finally { if (request === tableLoadGeneration.current) setTableLoading(false); }
  };

  useEffect(() => {
    if (draft.loading || !draftTable?.id || restoredDraftTable.current === draftTable.id) return;
    restoredDraftTable.current = draftTable.id;
    let current = true;
    getMyStore().then(({ branchIds }) => getPosTables(branchIds?.[0])).then(tables => {
      if (!current) return;
      const table = tables.find(item => item.id === draftTable.id);
      if (table) loadTable(table);
      else { restoredDraftTable.current = null; setDraftTable(null); }
    }).catch(() => { if (current) setError('No se pudo recuperar la mesa seleccionada.'); });
    return () => { current = false; };
  }, [draft.loading, draftTable?.id]);

  const selectTable = table => {
    const close = () => setTablePickerOpen(false);
    if ((selectedTable?.id || null) === (table?.id || null)) {
      close();
      if (table && unsavedLines.length === 0) loadTable(table);
      return;
    }
    // En venta directa todo está pendiente; en una mesa, solo lo no enviado a cocina.
    const pending = selectedTable ? unsavedLines : lines;
    if (!pending.length) { close(); loadTable(table); return; }
    const units = pending.reduce((sum, line) => sum + line.qty, 0);
    const destination = table ? table.name : 'venta directa';
    Alert.alert(
      `¿Llevar ${units} ${units === 1 ? 'producto' : 'productos'} a ${destination}?`,
      selectedTable ? `Aún no se envían a cocina en ${selectedTable.name}.` : 'Tienes una venta directa en curso.',
      [
        { text: `Llevar a ${destination}`, onPress: () => { close(); loadTable(table, pending); } },
        { text: 'Descartar productos', style: 'destructive', onPress: () => { close(); loadTable(table); } },
        { text: 'Cancelar', style: 'cancel' },
      ],
    );
  };

  const saveTableItems = async () => {
    if (!selectedTable || !unsavedLines.length || actionLock.current) return;
    actionLock.current = true;
    setConfirming(true); setError('');
    try {
      const latest = await getOpenPosOrdersForTable(selectedTable.id);
      let primaryId;
      if (latest.length) {
        primaryId = latest[0].id;
        await appendPosItemsToOrder(latest[0].id, unsavedLines, taxRate);
      } else {
        const saved = await createPosOrder({ items: unsavedLines, paymentMethod: 'cash', taxRate, customer: {}, tableId: selectedTable.id, keepOpen: true });
        primaryId = saved.id;
      }
      const addedTotal = unsavedLines.reduce((sum, line) => sum + line.price * line.qty, 0);
      setCart(current => Object.fromEntries(Object.entries(current).map(([key, line]) => [key, { ...line, savedQty: line.qty, orderId: line.orderId || primaryId }])));
      setTableOrders(current => current.length
        ? current.map((order, index) => index === 0 ? { ...order, total: Number(order.total || 0) + addedTotal } : order)
        : [{ id: primaryId, total: addedTotal, status: 'pending', order_items: [] }]);
      try { setTableOrders(await getOpenPosOrdersForTable(selectedTable.id)); }
      catch { setError('Los productos se guardaron; el total se actualizará al volver a abrir la mesa.'); }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) { setError(err.message || 'No se pudo guardar el pedido de la mesa.'); }
    finally { setConfirming(false); actionLock.current = false; }
  };

  // Sin líneas no hay cupón que aplicar.
  React.useEffect(() => {
    if (lines.length === 0 && coupon) setCoupon(null);
  }, [lines.length, coupon, setCoupon]);

  const applyCoupon = async (code) => {
    const { org } = await getMyStore();
    const fresh = await validateCoupon(org.id, code, selectedTable ? tableAccountTotal : linesTotal);
    setCoupon(fresh);
    setError('');
  };
  // Unidades por producto (suma todas sus líneas: base + variantes):
  // la tarjeta muestra cuántas lleva en el pedido.
  const qtyByProduct = useMemo(() => {
    const map = {};
    for (const l of Object.values(cart)) {
      const pid = l.productId || l.id;
      map[pid] = (map[pid] || 0) + l.qty;
    }
    return map;
  }, [cart]);
  // Reserva estable: agregar al carrito no cambia el tamaño del scroll.
  const gridContentStyle = useMemo(() => [
    styles.grid,
    { paddingTop: toolbarHeight + 4, paddingBottom: barClearance + 68 },
  ], [toolbarHeight, barClearance]);

  // Tabs + buscador: el texto busca en todo el catálogo,
  // el tab filtra por categoría. Una pregunta, una respuesta.
  const q = normalizeSearch(search.trim());
  const filtered = useMemo(() => q ? products.filter(p => normalizeSearch(p.name).includes(q)) : products, [products, q]);

  // Páginas del pager: Todo + una por categoría. El slide horizontal
  // cambia de página y sincroniza el tab activo (§10).
  const { width } = useWindowDimensions();
  const pagerRef = useRef(null);
  const tabsRef = useRef(null);
  const tabLayouts = useRef({});
  const tabsWidth = useRef(0);
  const pages = useMemo(() => [{ id: null, name: 'Todo' }, ...categories], [categories]);
  const catalog = useMemo(() => buildPosCatalog(products, categories), [products, categories]);
  // Fotos del catálogo a disco apenas llegan los productos: cambiar de categoría no espera a la red.
  useEffect(() => { prefetchImages(products.map(p => p.image)); }, [products]);
  const settledPage = useRef(0);
  const requestedPage = useRef(null);
  const reduceMotion = useReduceMotion();
  // Posición del carrusel en el hilo nativo: mueve las píldoras de categoría con el dedo.
  const [scrollX] = useState(() => new Animated.Value(0));
  const [pagerOpacity] = useState(() => new Animated.Value(1));
  const onPagerScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true }), [scrollX]);
  const pageIndexFor = (id) => Math.max(pages.findIndex((p) => p.id === id), 0);
  const goToPage = (id) => {
    if (q) setSearch('');
    const index = pageIndexFor(id);
    requestedPage.current = index;
    setActiveCat(id);
    const adjacent = Math.abs(index - settledPage.current) === 1;
    if (adjacent || index === settledPage.current) {
      pagerRef.current?.scrollToIndex({ index, animated: adjacent });
      return;
    }
    // Salto lejano: fundido corto en vez de un corte (o de recorrer todas las categorías).
    settledPage.current = index;
    if (reduceMotion) { pagerRef.current?.scrollToIndex({ index, animated: false }); return; }
    pagerOpacity.stopAnimation();
    Animated.timing(pagerOpacity, { toValue: 0, duration: 80, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => {
      pagerRef.current?.scrollToIndex({ index, animated: false });
      Animated.timing(pagerOpacity, { toValue: 1, duration: 160, easing: Easing.bezier(0.23, 1, 0.32, 1), useNativeDriver: true }).start();
    });
  };
  const onPageSwiped = (event) => {
    const index = pageAtOffset(event.nativeEvent.contentOffset.x, width, pages.length);
    if (requestedPage.current != null && index !== requestedPage.current) return;
    requestedPage.current = null;
    settledPage.current = index;
    const page = pages[index];
    if (page) setActiveCat(page.id);
  };

  // El tab activo siempre visible: centra la tira de tabs en la
  // píldora activa con cada cambio (tap o slide).
  const measureTab = useCallback((id, layout) => {
    tabLayouts.current[id] = layout;
  }, []);
  useEffect(() => {
    const m = tabLayouts.current[activeCat || '__all'];
    const W = tabsWidth.current;
    if (!m || !W) return;
    const target = Math.max(0, m.x + m.width / 2 - W / 2);
    tabsRef.current?.scrollTo({ x: target, animated: true });
  }, [activeCat, categories.length]);

  // Toque en la tarjeta o en +: 1 toque, feedback háptico (§13).
  // Sin variantes ni extras se agrega directo al pedido, sin abrir
  // el detalle. Con opciones, se abre el detalle para elegir.
  // Guarda anti-doble-tap por producto.
  const checkingQuickAdd = useRef({});
  const addOrOpen = useCallback((p) => {
    const hasOptions = (data) =>
      (data?.groups?.length || 0) > 0 || (data?.extras?.length || 0) > 0;
    const cached = peekProductOptions(p.id);
    if (cached) {
      if (hasOptions(cached)) {
        setSelectedProduct(p);
        return;
      }
      add(p, 1);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      return;
    }
    if (checkingQuickAdd.current[p.id]) return;
    checkingQuickAdd.current[p.id] = true;
    getProductOptions(p.id)
      .then((data) => {
        if (!mounted.current) return;
        if (hasOptions(data)) setSelectedProduct(p);
        else {
          add(p, 1);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
      })
      .catch(() => {
        if (!mounted.current) return;
        add(p, 1);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      })
      .finally(() => {
        delete checkingQuickAdd.current[p.id];
      });
  }, [add]);

  const openProductDetail = useCallback(product => {
    Keyboard.dismiss();
    setSelectedProduct(product);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  const renderCard = useCallback(({ item: product }) => (
    <PosProductCard product={product} inCart={qtyByProduct[product.id] || 0} onAdd={addOrOpen} onOpen={openProductDetail} />
  ), [qtyByProduct, addOrOpen, openProductDetail]);

  const charge = async ({ tip = 0 } = {}) => {
    // La cuenta de mesa siempre es consumo en local; la venta directa exige elegir despacho.
    if (!lines.length || (!selectedTable && !dispatch) || actionLock.current) return;
    actionLock.current = true;
    setConfirming(true);
    setError('');
    try {
      let order;
      if (selectedTable) {
        let openOrders = await getOpenPosOrdersForTable(selectedTable.id);
        if (unsavedLines.length) {
          let primaryId;
          if (openOrders.length) await appendPosItemsToOrder(openOrders[0].id, unsavedLines, taxRate);
          else {
            const created = await createPosOrder({ items: unsavedLines, paymentMethod: method, taxRate, tableId: selectedTable.id, keepOpen: true });
            primaryId = created.id;
          }
          primaryId = primaryId || openOrders[0]?.id;
          const addedTotal = unsavedLines.reduce((sum, line) => sum + line.price * line.qty, 0);
          setCart(current => Object.fromEntries(Object.entries(current).map(([key, line]) => [key, { ...line, savedQty: line.qty, orderId: line.orderId || primaryId }])));
          setTableOrders(current => current.length
            ? current.map((item, index) => index === 0 ? { ...item, total: Number(item.total || 0) + addedTotal } : item)
            : [{ id: primaryId, total: addedTotal, status: 'pending', order_items: [] }]);
          openOrders = await getOpenPosOrdersForTable(selectedTable.id);
        }
        if (!openOrders.length) throw new Error('La cuenta de esta mesa ya no tiene pedidos abiertos.');
        const paid = await payOpenPosTableOrders(openOrders, method, tip, coupon);
        order = { id: openOrders[0].id, order_number: openOrders[0].order_number, total: paid.total, tip };
        setTableOrders([]);
        setSelectedTable(null);
        setDraftTable(null);
      } else {
        order = await createPosOrder({ items: lines, paymentMethod: method, taxRate, coupon, dispatch });
      }
      setDispatch(null);
      // Keep the successful charge visible even if local storage fails.
      // Clearing memory immediately prevents submitting the same draft again.
      draft.clear().catch(() => Alert.alert('Venta cobrada', 'No se pudo limpiar el borrador del dispositivo. No vuelvas a cobrar esta venta.'));
      setCartOpen(false);
      setCheckoutOpen(false);
      router.push({ pathname: '/venta-registrada', params: {
        id: order.id, pedido: String(order.order_number || order.id.slice(0, 6)),
        total: String(order.total), method: METHOD_LABELS[method],
        canal: saleChannel(selectedTable ? 'local' : dispatch),
        propina: String(order.tip || 0),
      } });
    } catch (err) {
      setError(err.message || 'Error al cobrar.');
    } finally {
      setConfirming(false);
      actionLock.current = false;
    }
  };

  const productEditor = <ProductSheet
    key={editingLine?.id || selectedProduct?.id || 'closed'}
    visible={!!selectedProduct}
    onClose={() => { setSelectedProduct(null); setEditingLine(null); }}
    product={selectedProduct}
    initialSelection={editingLine?.selection || null}
    editing={!!editingLine}
    quantity={editingLine?.qty || 1}
    onAdd={(product, qty, selection) => {
      if (editingLine) setCart(current => editCartLine(current, editingLine.id, product, selection));
      else add(product, qty, selection);
    }}
  />;

  const customAmountSheet = <CustomAmountSheet visible={!!customAmount} line={customAmount?.line || null}
    onClose={() => setCustomAmount(null)} onConfirm={saveCustomAmount} onDelete={deleteCustomAmount} />;

  const leavePos = () => {
    Keyboard.dismiss();
    if (!lines.length) { onBack(); return; }
    Alert.alert('Venta en curso', 'Puedes guardar esta venta para continuarla más tarde.', [
      { text: 'Seguir vendiendo', style: 'cancel' },
      { text: 'Guardar y salir', onPress: () => draft.flush().then(onBack).catch(() => setError('No se pudo guardar la venta. Inténtalo de nuevo.')) },
      { text: 'Descartar venta', style: 'destructive', onPress: () => draft.clear().then(onBack).catch(() => setError('No se pudo descartar el borrador. Inténtalo de nuevo.')) },
    ]);
  };
  if (draft.error) return <View style={styles.container}>
    <ScreenHeader onBack={onBack} title="Punto de venta" />
    <View style={styles.center}>
      <Text style={styles.error}>{draft.error}</Text>
      <TouchableOpacity style={styles.button} onPress={draft.retry}><Text style={styles.buttonText}>Reintentar</Text></TouchableOpacity>
      {draft.canDiscard && <TouchableOpacity style={styles.button} onPress={() => Alert.alert('Descartar borrador', 'Se eliminará la venta guardada en este dispositivo.', [
        { text: 'Cancelar', style: 'cancel' }, { text: 'Descartar', style: 'destructive', onPress: () => draft.clear().catch(() => {}) },
      ])}><Text style={styles.buttonText}>Descartar borrador</Text></TouchableOpacity>}
    </View>
  </View>;
  if (loading || draft.loading) {
    return <SellSkeleton onBack={onBack} />;
  }

  if (register.loading && !register.settings) return <SellSkeleton onBack={onBack} />;
  if (register.blocksPos && !register.shift) {
    const allowed = canManageShifts(storeInfo?.staff);
    return <View style={styles.container}>
      <ScreenHeader onBack={onBack} title="Punto de venta" />
      <View style={styles.cashClosed}>
        <View style={styles.cashBadge}><Lock size={28} color="#6E6E73" /></View>
        <Text style={styles.cashTitle} accessibilityRole="header">La caja está cerrada</Text>
        <Text style={styles.cashText}>{allowed ? 'Ábrela para empezar a vender.' : 'Pide a un vendedor o encargado que la abra para empezar a vender.'}</Text>
        {register.error ? <Text style={styles.cashError}>{register.error}</Text> : null}
        {allowed ? <TouchableOpacity style={styles.cashButton} onPress={() => setCashOpen(true)} accessibilityRole="button">
          <Text style={styles.cashButtonText}>Abrir caja</Text>
        </TouchableOpacity> : <TouchableOpacity style={styles.cashSecondary} onPress={register.refresh} accessibilityRole="button">
          <Text style={styles.cashSecondaryText}>Volver a revisar</Text>
        </TouchableOpacity>}
      </View>
      <Modal visible={cashOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setCashOpen(false)}>
        <CashRegister register={register} staff={storeInfo?.staff} userId={storeInfo?.user?.id} organizationId={storeInfo?.org?.id}
          onClose={() => setCashOpen(false)} onChanged={shift => { if (shift) setCashOpen(false); }} />
      </Modal>
    </View>;
  }

  if (checkoutOpen) {
    return (
      <>
      <CheckoutScreen
        lines={lines}
        taxRate={taxRate}
        totalOverride={selectedTable ? tableAccountTotal : undefined}
        method={method}
        onMethod={setMethod}
        onConfirm={charge}
        confirming={confirming}
        error={error}
        discount={checkoutDiscount}
        couponCode={coupon?.code}
        couponMinTotal={coupon?.min_total || 0}
        coupon={coupon}
        hideDispatch={!!selectedTable}
        tipEnabled={!!selectedTable}
        dispatch={selectedTable ? 'local' : dispatch}
        onDispatch={setDispatch}
        onApplyCoupon={applyCoupon}
        onRemoveCoupon={() => { setCoupon(null); setError(''); }}
        onBack={() => {
          setCheckoutOpen(false);
          setCartOpen(true);
        }}
        onCancel={() => setCheckoutOpen(false)}
      />
      {productEditor}
      </>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.catalogToolbar}
        onLayout={event => setToolbarHeight(event.nativeEvent.layout.height)}>
          <ScreenHeader onBack={leavePos} title={selectedTable?.name || 'Venta directa'}
            titleIcon={selectedTable ? <UtensilsCrossed size={16} color="#292929" /> : <ShoppingBag size={16} color="#292929" />}
            subtitle={!selectedTable ? 'Sin mesa'
              : tableLoading ? 'Abriendo cuenta…'
              : tableOrders.length ? `${fmtMoney(tableAccountTotal)} · ${tableOrders.length} ${tableOrders.length === 1 ? 'pedido' : 'pedidos'}`
              : unsavedTotal ? `Cuenta nueva · ${fmtMoney(unsavedTotal)}` : 'Mesa libre'}
            onTitlePress={() => { Keyboard.dismiss(); setTablePickerOpen(true); }}
            titleAccessibilityLabel={selectedTable ? `${selectedTable.name}, cuenta ${fmtMoney(tableAccountTotal)}. Cambiar mesa` : 'Venta directa, sin mesa. Elegir mesa'}
            actionWidth={allowCustomAmount ? 88 : 44}
            action={<View style={styles.headerActions}>
              {allowCustomAmount && <Pressable onPress={() => { Keyboard.dismiss(); setCustomAmount({ line: null }); }}
                accessibilityRole="button" accessibilityLabel="Agregar monto libre" accessibilityHint="Cobra un valor que no está en los productos"
                style={({ pressed }) => [styles.headerIcon, pressed && { opacity: 0.5 }]}>
                <Calculator size={20} color="#737373" />
              </Pressable>}
              <SearchButton open={searchOpen} onPress={openSearch} label="Buscar productos" />
            </View>} />
      {searchOpen && <SearchBar value={search} onChangeText={setSearch} onCancel={closeSearch}
        placeholder="Buscar productos" inputRef={searchInputRef} />}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {draft.saveError ? <Pressable onPress={() => draft.flush().catch(() => {})} accessibilityRole="button" accessibilityLabel="Reintentar guardar venta">
        <Text style={styles.error}>{draft.saveError} Toca para reintentar.</Text>
      </Pressable> : null}

      {categories.length > 0 && !q && (
        <ScrollView
          ref={tabsRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
          style={styles.tabsScroll}
          onLayout={(e) => {
            tabsWidth.current = e.nativeEvent.layout.width;
          }}
        >
          <TabPill
            id="__all"
            name="Todo"
            selected={activeCat === null}
            index={0} scrollX={scrollX} width={width}
            onPress={() => goToPage(null)}
            a11yLabel="Todas las categorías"
            onMeasure={measureTab}
          />
          {categories.map((c, i) => (
            <TabPill
              key={c.id}
              index={i + 1} scrollX={scrollX} width={width}
              id={c.id}
              name={c.name}
              selected={activeCat === c.id}
              onPress={() => goToPage(c.id)}
              a11yLabel={`Categoría ${c.name}`}
              onMeasure={measureTab}
            />
          ))}
        </ScrollView>
      )}

      </View>
      {q ? (
        <PosCatalogPage key={`search:${q}`} pageKey={scrollKey} width={width}
          products={filtered} title="Resultados" renderCard={renderCard}
          emptyText={`Sin resultados para «${search.trim()}». Revisa la ortografía o prueba con otra palabra.`}
          onScroll={catalogScroll(scrollKey)} readOffset={readCatalogOffset} contentStyle={gridContentStyle} />
      ) : (
        <Animated.View style={[styles.pager, { opacity: pagerOpacity }]}>
        <Animated.FlatList
          ref={pagerRef}
          data={pages}
          onScroll={onPagerScroll}
          scrollEventThrottle={16}
          horizontal
          pagingEnabled
          directionalLockEnabled
          decelerationRate="fast"
          disableIntervalMomentum
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          windowSize={5}
          removeClippedSubviews={false}
          onScrollBeginDrag={() => { requestedPage.current = null; }}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(pg) => pg.id || '__all'}
          style={styles.pager}
          initialScrollIndex={pageIndexFor(activeCat)}
          getItemLayout={(_, index) => ({
            length: width,
            offset: width * index,
            index,
          })}
          onLayout={() => {
            const index = pageIndexFor(activeCat);
            settledPage.current = index;
            pagerRef.current?.scrollToIndex({ index, animated: false });
          }}
          onMomentumScrollEnd={onPageSwiped}
          onScrollToIndexFailed={({ index }) => {
            pagerRef.current?.scrollToOffset({ offset: index * width, animated: false });
          }}
          renderItem={({ item: pg }) => (
            <PosCatalogPage pageKey={pg.id || '__all'} width={width}
              sections={!pg.id ? catalog.sections : undefined}
              products={pg.id ? catalog.byCategory.get(pg.id) || [] : undefined}
              title={pg.name} renderCard={renderCard} onScroll={catalogScroll(pg.id || '__all')}
              readOffset={readCatalogOffset} contentStyle={gridContentStyle} />
          )}
        />
        </Animated.View>
      )}

      {lines.length > 0 && (
        <View
          style={[styles.floatWrap, { bottom: barClearance }]}
          pointerEvents="box-none"
        >
          <TouchableOpacity
            style={styles.viewOrder}
            onPress={() => setCartOpen(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Ver pedido, ${count} productos, ${fmtMoney(total)}`}
          >
            <View style={styles.viewQty}>
              <Text style={styles.viewQtyText}>{count}</Text>
            </View>
            <Text style={styles.viewOrderText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              Ver pedido {fmtMoney(total)}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {!cartOpen && productEditor}
      {!cartOpen && customAmountSheet}

      <CartSheet
        onEdit={editProduct}
        canEdit={canEditProduct}
        editor={cartOpen ? <>{productEditor}{customAmountSheet}</> : null}
        visible={cartOpen}
        onClose={() => setCartOpen(false)}
        lines={lines}
        taxRate={taxRate}
        onChangeQty={changeQty}
        onClearCart={selectedTable ? undefined : () => draft.clear()}
        tableName={selectedTable?.name || 'Venta directa'}
        isTable={!!selectedTable}
        tableTotal={selectedTable ? tableAccountTotal : total}
        tableSaveTotal={unsavedTotal}
        onChangeTable={() => { setCartOpen(false); setTablePickerOpen(true); }}
        onSaveTableOrder={selectedTable && unsavedLines.length ? saveTableItems : undefined}
        tableSaveBusy={confirming}
        hideCoupon={!!selectedTable}
        coupon={coupon}
        discount={discount}
        onApplyCoupon={applyCoupon}
        onRemoveCoupon={() => setCoupon(null)}
        onCheckout={() => {
          setError('');
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />
      <TablePickerSheet visible={tablePickerOpen} selectedTableId={selectedTable?.id || null} onSelect={selectTable} onClose={() => setTablePickerOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  headerActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  headerIcon: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  catalogToolbar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, backgroundColor: SCREEN_BACKGROUND, paddingBottom: 12 },
  container: { flex: 1, backgroundColor: SCREEN_BACKGROUND, overflow: 'hidden' },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: SCREEN_BACKGROUND,
  },
  error: { color: '#FF3B30', fontSize: 13, paddingHorizontal: 16 },
  cashClosed: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 8, paddingBottom: 60 },
  cashBadge: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#E9E9E6', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  cashTitle: { fontSize: 22, lineHeight: 28, fontWeight: '600', color: '#111', letterSpacing: -0.4, textAlign: 'center' },
  cashText: { fontSize: 15, lineHeight: 21, color: '#6E6E73', textAlign: 'center' },
  cashError: { fontSize: 14, color: '#C62828', textAlign: 'center' },
  cashButton: { marginTop: 16, minHeight: 52, minWidth: 220, paddingHorizontal: 28, borderRadius: BUTTON_RADIUS, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  cashButtonText: { color: '#fff', fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  cashSecondary: { marginTop: 16, minHeight: 48, paddingHorizontal: 24, borderRadius: BUTTON_RADIUS, borderWidth: 1, borderColor: '#D8D8D8', alignItems: 'center', justifyContent: 'center' },
  cashSecondaryText: { color: '#111', fontSize: 16, fontWeight: '600' },
  // Tabs superiores: altura fija y sin compresión para que nunca
  // se deformen (carga async, nombres largos o rotación).
  // Píldoras de 40pt con feedback instantáneo al tocar (§1).
  tabsScroll: { height: 48, marginTop: 12, flexGrow: 0, flexShrink: 0 },
  tabs: { paddingHorizontal: 16, alignItems: 'center', gap: 8 },
  tab: { borderRadius: BUTTON_RADIUS,
    height: 40,
    flexShrink: 0,
    maxWidth: 240,
    paddingHorizontal: 16,

    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: { fontSize: 14, fontWeight: '600', color: '#000' },
  tabTextOn: { color: '#fff' },
  // Posición absoluta explícita: StyleSheet.absoluteFillObject ya no existe en esta versión de RN.
  tabFill: { position: 'absolute', top: -1, left: -1, right: -1, bottom: -1, borderRadius: BUTTON_RADIUS, backgroundColor: '#000' },
  tabLabelOn: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  section: { fontSize: 15, fontWeight: '700', color: '#000', paddingHorizontal: 20, marginBottom: 6, marginTop: 8 },
  // Pager entre categorías: cada página ocupa el ancho completo y
  // el slide sincroniza el tab (§10). Listas internas con scroll propio.
  pager: { flex: 1 },
  page: { flex: 1 },
  list: { flex: 1 },
  // Encabezados de categoría dentro del Todo + filas de a pares.
  catHeader: {
    fontSize: 15,
    fontWeight: '700',
    color: '#000',
    paddingHorizontal: 4,
    marginTop: 14,
    marginBottom: 6,
  },
  catHeaderFirst: { marginTop: 8 },
  catRow: { flexDirection: 'row', gap: 10 },
  cell: { flex: 1 },
  grid: { padding: 12, paddingTop: 4, paddingBottom: 16 },
  gridRow: { gap: 10 },
  empty: { color: '#999', fontSize: 13, textAlign: 'center', marginTop: 24 },
  // Tarjeta: foto a sangre con degradado negro inferior donde
  // asientan nombre y precio en blanco para el contraste.
  // Botón flotante sobre el contenido (§12): sin fondo sólido,
  // el contenido desplaza por debajo. Sombra profunda para
  // separarlo del contenido.
  floatWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
  },
  viewOrder: { borderRadius: BUTTON_RADIUS,
    backgroundColor: ACCENT_BLUE,
    paddingHorizontal: 16,
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  viewQty: {
    backgroundColor: '#fff',
    borderRadius: 999,
    minWidth: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    paddingHorizontal: 6,
  },
  viewQtyText: { color: ACCENT_BLUE, fontSize: 16, fontWeight: '700' },
  viewOrderText: { flexShrink: 1, color: '#fff', fontWeight: '600', fontSize: 16, lineHeight: 20 },
  button: { borderRadius: BUTTON_RADIUS,
    backgroundColor: '#000',

    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    paddingHorizontal: 32,
  },
  buttonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  okCheck: {
    width: 72,
    height: 72,
    borderRadius: 999,
    backgroundColor: '#000',
    color: '#fff',
    fontSize: 36,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 72,
    overflow: 'hidden',
  },
  okTitle: { fontSize: 20, fontWeight: '800', color: '#000', marginTop: 16 },
  okTotal: { fontSize: 36, fontWeight: '800', color: '#000', marginTop: 6, letterSpacing: -0.5 },
  okSub: { fontSize: 13, color: '#888', marginTop: 4, marginBottom: 8 },
});
