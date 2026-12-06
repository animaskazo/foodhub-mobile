import { Divider, HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, lineLimit, minimumScaleFactor, monospacedDigit, padding } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';
import { PlatformColor } from 'react-native';

/**
 * Widget "Hoy en FoodHub": pedidos del día y total vendido, en todos los tamaños:
 * pantalla de inicio (pequeño, mediano, grande; el pequeño también en StandBy) y
 * pantalla bloqueada (rectangular, circular, en línea).
 *
 * El widget no consulta Supabase (WidgetKit no permite trabajo asíncrono aquí):
 * la app le entrega los datos con updateTimeline cuando cambian (lib/todayWidget.js).
 * Esta función corre aislada en la extensión: sin hooks ni nada declarado fuera de ella.
 *
 * props: { day, revenue, orders, business, updatedAt, signedOut,
 *          channels: [{ label, orders, revenue }], recent: [{ number, total, status, time }] }
 */
const TodaySales = (props, environment) => {
  'widget';
  const pad = n => (n < 10 ? `0${n}` : `${n}`);
  const money = value => `$${String(Math.round(Number(value) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
  const now = environment.date ? new Date(environment.date) : new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  // Datos de otro día (la app no se abre desde ayer): en cero, nunca los de ayer.
  const fresh = props.day === today && !props.signedOut;
  const revenue = fresh ? props.revenue : 0;
  const orders = fresh ? props.orders : 0;
  const channels = fresh ? (props.channels || []) : [];
  const recent = fresh ? (props.recent || []) : [];
  const ordersLabel = `${orders} ${orders === 1 ? 'pedido' : 'pedidos'}`;
  const ticket = orders ? revenue / orders : 0;
  const business = props.business || 'FoodHub';
  const updated = props.updatedAt ? new Date(props.updatedAt) : null;
  const footer = props.signedOut ? 'Inicia sesión en FoodHub'
    : !fresh || !updated ? 'Abre FoodHub para actualizar'
    : `Actualizado ${pad(updated.getHours())}:${pad(updated.getMinutes())}`;

  const background = containerBackground(PlatformColor('systemBackground'), 'widget');
  const secondary = foregroundStyle({ type: 'hierarchical', style: 'secondary' });
  const tertiary = foregroundStyle({ type: 'hierarchical', style: 'tertiary' });
  const amount = size => [font({ size, weight: 'bold', design: 'rounded' }), monospacedDigit(), lineLimit(1), minimumScaleFactor(0.5)];
  const family = environment.widgetFamily;

  // ---- Pantalla bloqueada ----
  if (family === 'accessoryInline') {
    return <Text modifiers={[background]}>{props.signedOut ? 'FoodHub' : `${money(revenue)} · ${ordersLabel}`}</Text>;
  }
  if (family === 'accessoryCircular') {
    return <VStack spacing={0} modifiers={[background]}>
      <Text modifiers={amount(22)}>{`${orders}`}</Text>
      <Text modifiers={[font({ size: 10, weight: 'medium' }), lineLimit(1)]}>{orders === 1 ? 'pedido' : 'pedidos'}</Text>
    </VStack>;
  }
  if (family === 'accessoryRectangular') {
    return <VStack alignment="leading" spacing={1} modifiers={[background]}>
      <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), lineLimit(1)]}>Hoy · {business}</Text>
      <Text modifiers={[font({ textStyle: 'headline', weight: 'bold', design: 'rounded' }), monospacedDigit(), lineLimit(1), minimumScaleFactor(0.6)]}>{money(revenue)}</Text>
      <Text modifiers={[font({ textStyle: 'caption' }), lineLimit(1)]}>{ordersLabel}</Text>
    </VStack>;
  }

  const header = <HStack>
    <Text modifiers={[font({ textStyle: family === 'systemSmall' ? 'caption' : 'subheadline', weight: 'semibold' }), lineLimit(1)]}>{business}</Text>
    <Spacer />
    <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>Hoy</Text>
  </HStack>;

  // ---- Grande: totales + por canal + últimos pedidos ----
  if (family === 'systemLarge' || family === 'systemExtraLarge') {
    return <VStack alignment="leading" spacing={10} modifiers={[background, padding({ all: 4 })]}>
      {header}
      <HStack alignment="bottom" spacing={12}>
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>Total vendido</Text>
          <Text modifiers={amount(34)}>{money(revenue)}</Text>
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={2}>
          <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>Pedidos</Text>
          <Text modifiers={amount(34)}>{`${orders}`}</Text>
        </VStack>
      </HStack>
      <Text modifiers={[font({ textStyle: 'caption' }), secondary, monospacedDigit()]}>{orders ? `Ticket promedio ${money(ticket)}` : 'Sin ventas todavía'}</Text>
      <Divider />
      <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), secondary]}>Por canal</Text>
      {channels.length ? channels.slice(0, 4).map(channel => <HStack key={channel.label}>
        <Text modifiers={[font({ textStyle: 'subheadline' })]}>{channel.label}</Text>
        <Text modifiers={[font({ textStyle: 'caption' }), tertiary]}>{` ${channel.orders}`}</Text>
        <Spacer />
        <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), monospacedDigit()]}>{money(channel.revenue)}</Text>
      </HStack>) : <Text modifiers={[font({ textStyle: 'subheadline' }), tertiary]}>—</Text>}
      <Divider />
      <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), secondary]}>Últimos pedidos</Text>
      {recent.length ? recent.slice(0, 3).map(order => <HStack key={order.number}>
        <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), monospacedDigit()]}>{`#${order.number}`}</Text>
        <Text modifiers={[font({ textStyle: 'caption' }), secondary, lineLimit(1)]}>{` ${order.time} · ${order.status}`}</Text>
        <Spacer />
        <Text modifiers={[font({ textStyle: 'subheadline' }), monospacedDigit()]}>{money(order.total)}</Text>
      </HStack>) : <Text modifiers={[font({ textStyle: 'subheadline' }), tertiary]}>—</Text>}
      <Spacer />
      <Text modifiers={[font({ textStyle: 'caption2' }), tertiary, lineLimit(1)]}>{footer}</Text>
    </VStack>;
  }

  // ---- Mediano ----
  if (family === 'systemMedium') {
    return <VStack alignment="leading" spacing={0} modifiers={[background, padding({ all: 4 })]}>
      {header}
      <Spacer />
      <HStack alignment="bottom" spacing={16}>
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>Total vendido</Text>
          <Text modifiers={amount(30)}>{money(revenue)}</Text>
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={2}>
          <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>Pedidos</Text>
          <Text modifiers={amount(30)}>{`${orders}`}</Text>
        </VStack>
      </HStack>
      <Spacer />
      <HStack>
        <Text modifiers={[font({ textStyle: 'caption2' }), tertiary, lineLimit(1)]}>{footer}</Text>
        <Spacer />
        {orders ? <Text modifiers={[font({ textStyle: 'caption2' }), secondary, monospacedDigit()]}>{`Ticket ${money(ticket)}`}</Text> : null}
      </HStack>
    </VStack>;
  }

  // ---- Pequeño (y StandBy) ----
  return <VStack alignment="leading" spacing={0} modifiers={[background, padding({ all: 2 })]}>
    {header}
    <Spacer />
    <Text modifiers={[font({ textStyle: 'caption' }), secondary]}>Total vendido</Text>
    <Text modifiers={amount(28)}>{money(revenue)}</Text>
    <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), monospacedDigit()]}>{ordersLabel}</Text>
    <Spacer />
    <Text modifiers={[font({ textStyle: 'caption2' }), tertiary, lineLimit(2)]}>{footer}</Text>
  </VStack>;
};

export default createWidget('TodaySales', TodaySales, {
  day: '', revenue: 0, orders: 0, business: '', updatedAt: null, signedOut: false, channels: [], recent: [],
});
