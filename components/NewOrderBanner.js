import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { BellRing, ChevronRight, UtensilsCrossed } from 'lucide-react-native';
import { Image } from 'expo-image';
import { orderItemImage, requestOpenOrder, subscribeNewOrders } from '../lib/newOrderAlerts';
import { playNewOrderSound } from '../lib/newOrderSound';
import { fmtMoney } from '../lib/store';
import { useReduceMotion } from './PinPad';

const VISIBLE_MS = 8000;
const CHANNEL = { online: 'Tienda online', whatsapp: 'WhatsApp' };
const DELIVERY = { delivery: 'Delivery', pickup: 'Retiro' };

// Hasta 6 productos a la vista; el resto se resume en "+N productos más".
const MAX_ITEMS = 6;

function summary(order) {
  const items = (order.order_items || []).filter(item => item.product_name).map((item, index) => ({
    key: `${index}-${item.product_name}`,
    qty: Number(item.quantity) || 1,
    name: item.product_name,
    price: Number(item.total_price) || (Number(item.unit_price) || 0) * (Number(item.quantity) || 1),
    image: orderItemImage(item),
    detail: (item.order_item_variants || []).map(variant => variant.variant_option_name).filter(Boolean).join(' · '),
  }));
  const shown = items.slice(0, items.length > MAX_ITEMS ? MAX_ITEMS - 1 : MAX_ITEMS);
  return { shown, more: items.length - shown.length, spoken: items.map(item => `${item.qty} ${item.name}`).join(', ') };
}

/**
 * Aviso de pedido nuevo: nace del borde superior (como si saliera de la isla/notch),
 * baja con un resorte, suena y vibra. Se descarta solo, deslizándolo hacia arriba o al tocarlo
 * (lleva a Pedidos). Si llegan varios, se muestran de a uno con un contador.
 */
export default function NewOrderBanner() {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const [queue, setQueue] = useState([]);
  const current = queue[0];
  const [height, setHeight] = useState(140);
  const [progress] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  // paused: el dedo está sobre el aviso. leaving: se está yendo (cierre automático, deslizar o tocar).
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const currentId = current?.id;

  useEffect(() => subscribeNewOrders(order => {
    setQueue(list => list.some(item => item.id === order.id) ? list : [...list, order]);
  }), []);

  // Cada pedido que pasa al frente: entra, suena y vibra.
  useEffect(() => {
    if (!currentId) return undefined;
    playNewOrderSound();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const second = setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}), 380);
    if (reduceMotion) Animated.timing(progress, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    else Animated.spring(progress, { toValue: 1, stiffness: 260, damping: 22, mass: 1, useNativeDriver: true }).start();
    return () => clearTimeout(second);
    // reduceMotion no reinicia la entrada (sonaría de nuevo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId, progress]);

  // Cierre automático: corre mientras nadie lo toca.
  useEffect(() => {
    if (!currentId || paused || leaving) return undefined;
    const timer = setTimeout(() => setLeaving(true), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [currentId, paused, leaving]);

  // Salida hacia el borde; al terminar pasa al siguiente de la cola.
  useEffect(() => {
    if (!leaving) return;
    Animated.timing(progress, { toValue: 0, duration: reduceMotion ? 160 : 280, easing: Easing.bezier(0.4, 0, 1, 1), useNativeDriver: true }).start(() => {
      drag.setValue(0);
      setLeaving(false);
      setPaused(false);
      setQueue(list => list.slice(1));
    });
  }, [leaving, progress, drag, reduceMotion]);

  const pan = useMemo(() => {
    const settle = () => {
      Animated.spring(drag, { toValue: 0, stiffness: 400, damping: 30, useNativeDriver: true }).start();
      setPaused(false);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => setPaused(true),
      // Hacia arriba sigue el dedo; hacia abajo se resiste (rubber band).
      onPanResponderMove: (_, g) => drag.setValue(g.dy < 0 ? g.dy : Math.sqrt(g.dy) * 3),
      onPanResponderRelease: (_, g) => { if (g.dy < -30 || g.vy < -0.5) setLeaving(true); else settle(); },
      onPanResponderTerminate: settle,
    });
  }, [drag]);

  if (!current) return null;

  const hidden = -(height + insets.top + 24);
  const translateY = Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [hidden, 0] }), drag);
  // Nace angosto pegado al borde y se ensancha mientras baja.
  const scaleX = reduceMotion ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1], extrapolate: 'clamp' });
  const scaleY = reduceMotion ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1], extrapolate: 'clamp' });
  const backdrop = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  const opacity = progress.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' });

  const { shown, more, spoken } = summary(current);
  const channel = CHANNEL[current.order_type] || 'Pedido';
  const delivery = DELIVERY[current.delivery_type];
  const number = current.order_number ? `#${current.order_number}` : '';
  const pending = queue.length - 1;
  const open = () => {
    setLeaving(true);
    router.navigate({ pathname: '/', params: { section: 'sales' } });
  };
  // Lleva a Pedidos y abre el detalle cuando el aviso ya se fue.
  const openDetail = () => {
    const order = current;
    open();
    setTimeout(() => requestOpenOrder(order), reduceMotion ? 200 : 340);
  };

  return <View style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}>
    {/* La app queda desenfocada detrás; tocar fuera del aviso lo descarta. */}
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: backdrop }]}>
      <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} />
      <Pressable style={[StyleSheet.absoluteFill, s.dim]} onPress={() => setLeaving(true)}
        accessibilityRole="button" accessibilityLabel="Cerrar aviso" />
    </Animated.View>
    <Animated.View {...pan.panHandlers}
      onLayout={event => setHeight(Math.ceil(event.nativeEvent.layout.height))}
      style={[s.wrap, { top: insets.top + 6, opacity, transform: [{ translateY }, { scaleX }, { scaleY }] }]}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLiveRegion="assertive"
        accessibilityLabel={`Nuevo pedido ${number} de ${current.customer_name || 'cliente'}, ${fmtMoney(current.total)}. ${spoken}. Toca para ver pedidos.`}
        accessibilityHint="Desliza hacia arriba para descartar"
        style={({ pressed }) => [s.card, pressed && { opacity: 0.92 }]}>
        <View style={s.head}>
          <View style={s.bell}><BellRing size={14} color="#000" strokeWidth={2.4} /></View>
          <Text style={s.kicker} numberOfLines={1}>Nuevo pedido · {channel}{delivery ? ` · ${delivery}` : ''}</Text>
          {!!number && <Text style={s.number}>{number}</Text>}
        </View>
        <View style={s.main}>
          <Text style={s.name} numberOfLines={1}>{current.customer_name || 'Cliente'}</Text>
          <Text style={s.total} numberOfLines={1}>{fmtMoney(current.total)}</Text>
        </View>
        {shown.length > 0 && <View style={s.list}>
          {shown.map(item => <View key={item.key} style={s.item}>
            <View style={s.thumb}>
              {item.image
                ? <Image source={{ uri: item.image }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={120} accessible={false} />
                : <UtensilsCrossed size={16} color="#636366" strokeWidth={1.8} />}
            </View>
            <Text style={s.qty}>{item.qty}×</Text>
            <View style={s.itemCopy}>
              <Text style={s.itemName} numberOfLines={1}>{item.name}</Text>
              {!!item.detail && <Text style={s.itemDetail} numberOfLines={1}>{item.detail}</Text>}
            </View>
            {item.price > 0 && <Text style={s.itemPrice}>{fmtMoney(item.price)}</Text>}
          </View>)}
          {more > 0 && <Text style={s.more}>{more === 1 ? '+1 producto más' : `+${more} productos más`}</Text>}
        </View>}
        <Pressable onPress={openDetail} accessibilityRole="button" accessibilityLabel={`Ver detalle del pedido ${number}`}
          style={({ pressed }) => [s.detailButton, pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 }]}>
          <Text style={s.detailText}>Ver pedido</Text>
          <ChevronRight size={18} color="#000" strokeWidth={2.4} />
        </Pressable>
        {pending > 0 && <Text style={s.queue}>{pending === 1 ? '1 pedido más en espera' : `${pending} pedidos más en espera`}</Text>}
        <View style={s.grabber} />
      </Pressable>
    </Animated.View>
  </View>;
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 10, right: 10 },
  card: {
    backgroundColor: '#000', borderRadius: 28, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10,
    shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 10 },
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bell: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  kicker: { flex: 1, color: '#A1A1A6', fontSize: 13, lineHeight: 17, fontWeight: '600' },
  number: { color: '#fff', fontSize: 13, lineHeight: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  main: { flexDirection: 'row', alignItems: 'baseline', gap: 12, marginTop: 10 },
  name: { flex: 1, color: '#fff', fontSize: 20, lineHeight: 25, fontWeight: '700', letterSpacing: -0.4 },
  total: { color: '#fff', fontSize: 20, lineHeight: 25, fontWeight: '700', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  detailButton: { marginTop: 14, minHeight: 46, borderRadius: 23, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  detailText: { color: '#000', fontSize: 16, lineHeight: 20, fontWeight: '600' },
  dim: { backgroundColor: 'rgba(0,0,0,0.18)' },
  list: { marginTop: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.16)', gap: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 40, height: 40, borderRadius: 10, overflow: 'hidden', backgroundColor: '#1C1C1E', alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 24, color: '#8E8E93', fontSize: 15, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  itemCopy: { flex: 1, minWidth: 0 },
  itemName: { color: '#fff', fontSize: 15, lineHeight: 20, fontWeight: '500' },
  itemDetail: { color: '#8E8E93', fontSize: 13, lineHeight: 17 },
  itemPrice: { color: '#D1D1D6', fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  more: { color: '#8E8E93', fontSize: 13, lineHeight: 17, fontWeight: '600', paddingLeft: 50 },
  queue: { color: '#8E8E93', fontSize: 12, lineHeight: 16, marginTop: 8, fontWeight: '500' },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.28)', marginTop: 10 },
});
