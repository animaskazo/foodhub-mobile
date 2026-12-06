import { Circle, Divider, Gauge, HStack, Image, RoundedRectangle, Spacer, Text, VStack, ZStack } from '@expo/ui/swift-ui';
import { clipShape, containerBackground, font, foregroundStyle, frame, gaugeStyle, lineLimit, minimumScaleFactor, monospacedDigit, opacity, padding, resizable, tint, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';
import { PlatformColor } from 'react-native';

/**
 * Widget "Hoy en FoodHub": lo vendido hoy y los pedidos en curso, en todos los tamaños:
 * pantalla de inicio (pequeño, mediano, grande; el pequeño también en StandBy) y
 * pantalla bloqueada (rectangular, circular, en línea). Al tocarlo abre Pedidos.
 *
 * El widget no consulta Supabase (WidgetKit no permite trabajo asíncrono aquí):
 * la app le entrega los datos con updateTimeline cuando cambian (lib/todayWidget.js).
 * Esta función corre aislada en la extensión: sin hooks ni nada declarado fuera de ella.
 *
 * props: { day, revenue, orders, business, logo (ruta local del logo), updatedAt, signedOut,
 *          channels: [{ label, orders, revenue }], active: { received, preparing, ready },
 *          hours: [{ h, revenue }] }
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
  const hours = fresh ? (props.hours || []) : [];
  const active = fresh && props.active ? props.active : { received: 0, preparing: 0, ready: 0 };
  const inProgress = (active.received || 0) + (active.preparing || 0) + (active.ready || 0);
  const ordersLabel = `${orders} ${orders === 1 ? 'pedido' : 'pedidos'}`;
  const ticket = orders ? revenue / orders : 0;
  const business = props.business || 'FoodHub';
  const updated = props.updatedAt ? new Date(props.updatedAt) : null;
  const footer = props.signedOut ? 'Inicia sesión en FoodHub'
    : !fresh || !updated ? 'Abre FoodHub para actualizar'
    : `Actualizado ${pad(updated.getHours())}:${pad(updated.getMinutes())}`;

  // Azul de FoodHub como único acento; los estados usan los colores de la app.
  const BLUE = '#1D4ED8';
  const STATUS = [
    { key: 'received', label: 'Por aceptar', one: 'por aceptar', color: PlatformColor('systemGray3') },
    { key: 'preparing', label: 'En cocina', one: 'en cocina', color: PlatformColor('systemOrange') },
    { key: 'ready', label: 'Listos', one: 'listo', many: 'listos', color: PlatformColor('systemGreen') },
  ];
  const open = widgetURL('foodhub-mobile:///?section=sales');
  const background = containerBackground(PlatformColor('systemBackground'), 'widget');
  const secondary = foregroundStyle({ type: 'hierarchical', style: 'secondary' });
  const tertiary = foregroundStyle({ type: 'hierarchical', style: 'tertiary' });
  const caption = [font({ textStyle: 'caption' }), secondary];
  const amount = size => [font({ size, weight: 'bold', design: 'rounded' }), monospacedDigit(), lineLimit(1), minimumScaleFactor(0.5)];
  const dot = (color, size = 8) => <Circle modifiers={[foregroundStyle(color), frame({ width: size, height: size })]} />;
  const family = environment.widgetFamily;

  // ---- Pantalla bloqueada ----
  if (family === 'accessoryInline') {
    return <Text modifiers={[background, open]}>{props.signedOut ? 'FoodHub' : `${money(revenue)} · ${ordersLabel}`}</Text>;
  }
  if (family === 'accessoryCircular') {
    return <Gauge value={orders ? inProgress / orders : 0}
      currentValueLabel={<Text modifiers={amount(20)}>{`${inProgress}`}</Text>}
      modifiers={[gaugeStyle('circularCapacity'), background, open]}>
      <Text>en curso</Text>
    </Gauge>;
  }
  if (family === 'accessoryRectangular') {
    return <VStack alignment="leading" spacing={1} modifiers={[background, open]}>
      <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), lineLimit(1)]}>FoodHub · hoy</Text>
      <Text modifiers={[font({ textStyle: 'headline', weight: 'bold', design: 'rounded' }), monospacedDigit(), lineLimit(1), minimumScaleFactor(0.6)]}>{money(revenue)}</Text>
      <Text modifiers={[font({ textStyle: 'caption' }), lineLimit(1)]}>{inProgress ? `${ordersLabel} · ${inProgress} en curso` : ordersLabel}</Text>
    </VStack>;
  }

  // Encabezado: marca + negocio + "Hoy".
  const header = <HStack spacing={6}>
    {props.logo
      ? <Image uiImage={props.logo} modifiers={[resizable(), frame({ width: 16, height: 16 }), clipShape('roundedRectangle', 4)]} />
      : <ZStack>
        <RoundedRectangle cornerRadius={4} modifiers={[foregroundStyle(BLUE), frame({ width: 16, height: 16 })]} />
        <Image systemName="fork.knife" size={9} color="#FFFFFF" />
      </ZStack>}
    <Text modifiers={[font({ textStyle: family === 'systemSmall' ? 'caption' : 'subheadline', weight: 'semibold' }), lineLimit(1)]}>{business}</Text>
    <Spacer />
    <Text modifiers={caption}>Hoy</Text>
  </HStack>;
  const footerText = <Text modifiers={[font({ textStyle: 'caption2' }), tertiary, lineLimit(1)]}>{footer}</Text>;

  // ---- Grande: total, venta por hora, canales y estados ----
  if (family === 'systemLarge' || family === 'systemExtraLarge') {
    const top = Math.max(1, ...hours.map(item => item.revenue));
    const best = Math.max(1, ...channels.map(channel => channel.revenue));
    return <VStack alignment="leading" spacing={10} modifiers={[background, open, padding({ all: 4 })]}>
      {header}
      <HStack alignment="bottom">
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={caption}>Vendido hoy</Text>
          <Text modifiers={amount(34)}>{money(revenue)}</Text>
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={2}>
          <Text modifiers={caption}>Pedidos</Text>
          <Text modifiers={amount(34)}>{`${orders}`}</Text>
        </VStack>
      </HStack>
      {hours.length ? <HStack alignment="bottom" spacing={6}>
        {hours.map((item, index) => <VStack key={item.h} spacing={3}>
          <RoundedRectangle cornerRadius={4} modifiers={[foregroundStyle(BLUE), opacity(index === hours.length - 1 ? 1 : 0.25),
            frame({ height: Math.max(3, Math.round(44 * item.revenue / top)) }), frame({ maxWidth: 1000 })]} />
          <Text modifiers={[font({ size: 9 }), tertiary, monospacedDigit()]}>{item.h}</Text>
        </VStack>)}
      </HStack> : null}
      <Divider />
      {channels.length ? channels.slice(0, 3).map(channel => <HStack key={channel.label} spacing={8}>
        <Text modifiers={[font({ textStyle: 'subheadline' }), lineLimit(1), frame({ width: 58, alignment: 'leading' })]}>{channel.label}</Text>
        <Gauge value={channel.revenue / best} modifiers={[gaugeStyle('linearCapacity'), tint(BLUE)]} />
        <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), monospacedDigit(), lineLimit(1), frame({ width: 78, alignment: 'trailing' })]}>{money(channel.revenue)}</Text>
      </HStack>) : <Text modifiers={[font({ textStyle: 'subheadline' }), tertiary]}>Sin ventas todavía</Text>}
      <Divider />
      <HStack>
        {STATUS.map((status, index) => <HStack key={status.key} spacing={5}>
          {index ? <Spacer /> : null}
          {dot(status.color, 7)}
          <Text modifiers={[font({ textStyle: 'footnote' }), monospacedDigit(), lineLimit(1)]}>
            {`${active[status.key] || 0} ${(active[status.key] || 0) === 1 ? status.one : (status.many || status.one)}`}
          </Text>
        </HStack>)}
      </HStack>
      <Spacer />
      {footerText}
    </VStack>;
  }

  // ---- Mediano: total a la izquierda, pedidos en curso a la derecha ----
  if (family === 'systemMedium') {
    return <VStack alignment="leading" spacing={0} modifiers={[background, open, padding({ all: 4 })]}>
      {header}
      <Spacer />
      <HStack alignment="center" spacing={14}>
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={caption}>Vendido hoy</Text>
          <Text modifiers={amount(28)}>{money(revenue)}</Text>
          <Text modifiers={[font({ textStyle: 'footnote' }), secondary, monospacedDigit(), lineLimit(1)]}>
            {orders ? `${ordersLabel} · ticket ${money(ticket)}` : ordersLabel}
          </Text>
        </VStack>
        <Spacer />
        <Divider />
        <VStack alignment="leading" spacing={6} modifiers={[frame({ width: 116 })]}>
          {STATUS.map(status => <HStack key={status.key} spacing={7}>
            {dot(status.color)}
            <Text modifiers={[font({ textStyle: 'footnote' }), lineLimit(1)]}>{status.label}</Text>
            <Spacer />
            <Text modifiers={[font({ textStyle: 'footnote', weight: 'bold' }), monospacedDigit()]}>{`${active[status.key] || 0}`}</Text>
          </HStack>)}
        </VStack>
      </HStack>
      <Spacer />
      {footerText}
    </VStack>;
  }

  // ---- Pequeño (y StandBy) ----
  return <VStack alignment="leading" spacing={0} modifiers={[background, open, padding({ all: 2 })]}>
    {header}
    <Spacer />
    <Text modifiers={caption}>Vendido hoy</Text>
    <Text modifiers={amount(26)}>{money(revenue)}</Text>
    <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), monospacedDigit()]}>{ordersLabel}</Text>
    <Spacer />
    {inProgress && fresh ? <HStack spacing={5}>
      {dot(PlatformColor('systemOrange'), 7)}
      <Text modifiers={[font({ textStyle: 'caption', weight: 'semibold' }), foregroundStyle(PlatformColor('systemOrange'))]}>{`${inProgress} en curso`}</Text>
    </HStack> : footerText}
  </VStack>;
};

export default createWidget('TodaySales', TodaySales, {
  day: '', revenue: 0, orders: 0, business: '', logo: '', updatedAt: '', signedOut: false, channels: [], recent: [],
  active: { received: 0, preparing: 0, ready: 0 }, hours: [],
});
