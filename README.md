# FoodHub Mobile (Expo)

App móvil para ver el **dashboard y las ventas** del local. Usa el mismo backend
Supabase que `foodhub-pos`, en carpeta separada.

## Configurar

1. Copiar credenciales (las mismas del proyecto web):

```bash
cp .env.example .env
```

2. Editar `.env` con los valores de `../foodhub-pos/.env.local`:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`

## Correr

```bash
npm install
npx expo start
```

Escanea el QR con **Expo Go** (Android/iOS) o presiona `w` para web.

## Qué incluye

- **Login** con email + contraseña (respeta cuentas desactivadas y PIN por cambiar,
  igual que la web).
- **Dashboard**: ventas de hoy (monto, nº pedidos, ticket promedio) + últimos 8
  pedidos del día.
- **Ventas**: lista de pedidos (filtro Hoy/Todas) con total, expandible por pedido
  para ver ítems y descuento. Pull-to-refresh en ambas pantallas.
- **Vender** (básico): productos disponibles + buscador, carrito con cantidades,
  método Efectivo/Tarjeta y cobro. Registra orden pagada con sus ítems y muestra
  confirmación con nº de pedido. Sin variantes, combos, cupones, mesas ni
  impresión (pendiente).

## Diseño

Claro, primario negro y botones pill, igual que el sistema de diseño web.

## Compilación nativa de iOS

Los módulos se compilan desde sus fuentes mediante
`expo.autolinking.ios.buildFromSource` en `package.json`. Esto evita mezclar
binarios precompilados de Expo Video y Expo Modules JSI con interfaces nativas
incompatibles, lo que causaba un cierre al iniciar la versión instalada.
Después de cambiar esta configuración, hay que actualizar los Pods y reconstruir
la aplicación; recargar JavaScript no modifica las bibliotecas nativas.

## Flujo de pedidos y ventas guardadas

- Pedidos se organiza en **Recibidos**, **En preparación** y **Listos**, con cambio de pestaña mediante toque o deslizamiento. Listos conserva los grupos mensuales y permite cargar más páginas.
- El botón de cada pedido propone el siguiente paso. La edición manual conserva todos los estados. El aviso permite deshacer cambios entre pendiente, confirmado y preparación, cuando no hay un despacho integrado.
- La edad del pedido se actualiza cada 30 segundos mientras la app está activa. Se muestra fuera de tiempo solo con un tiempo de preparación configurado y durante las etapas de preparación.
- El pago se informa desde `payments.status` y `payments.amount`. Cambiar el estado operativo a reembolsado no ejecuta una devolución de dinero.
- El acceso a WhatsApp prepara un mensaje según el estado; el usuario puede editarlo y enviarlo en WhatsApp.
- El carrito, sus extras, cupón, cliente y método de pago se guardan en el dispositivo, separados por usuario y organización. Guardar y salir conserva la venta; cobrarla o descartarla limpia el borrador. El cupón se revalida al cobrar.

Pruebas de reglas de negocio, persistencia y concurrencia: `npm run test:experience`.

En el detalle del pedido, **Registrar pago** abre un sheet nativo con el saldo actualizado y las opciones Efectivo, Tarjeta y Transferencia. Registra un pago recibido sin ejecutar un cargo ni cambiar el estado operativo. Reutiliza el pago pendiente con verificación de cambios concurrentes; los pagos online pendientes, devoluciones y registros parciales por conciliar se revisan desde la web.

“Listo” representa un pedido entregado: aparece en Listos, sin tiempos de espera ni una segunda acción de entrega. Los estados heredados `delivered` se presentan también como Listo, conservando los registros existentes. Las pantallas y sheets comparten una barra de título centrada de 44 pt y controles táctiles de 44 pt, siguiendo la referencia clara.

Al elegir Listo se guarda `delivered`, para cerrar también el pedido en el sistema compartido. Los pedidos antiguos con `ready` se consideran finalizados y no se modifican de forma masiva.

Los encabezados muestran únicamente el título y sus acciones. En Resumen no hay barra superior: la imagen o video de cover llega hasta el borde superior y cubre el área de la barra de estado, con el acceso Perfil sobre el cover.

Pedidos se filtra por Recibidos (pendientes, confirmados y programados), En preparación y Listos. El filtro Historial se eliminó. Los sheets usan títulos semibold de 24 pt y cierre de 56 pt, las acciones de avance son negras y compactas, y el botón completo del POS usa azul accent.

El detalle separa Estado del pedido, Estado del pago, Productos del pedido e Información del cliente. La tarjeta final informa Total del pedido con IVA incluido y muestra el monto de delivery solo en envíos a domicilio. El registro de pagos conserva el importe bruto del pedido.

La tarjeta final del pedido muestra el total registrado con IVA incluido como Total del pedido; la fila Delivery aparece solo para envíos a domicilio. El selector de fechas usa presentación nativa pageSheet y conserva períodos rápidos y rango personalizado.

Los pedidos con delivery muestran una vista previa nativa de Apple Maps dentro de Información del cliente en iOS 17 o superior. La dirección se geocodifica al abrir el detalle, sin solicitar la ubicación del dispositivo. Durante la carga se reserva el espacio del mapa; si no se encuentra la dirección, queda disponible el acceso externo. Android y web conservan la dirección y el botón de mapa externo. Este cambio requiere reconstruir la app por los módulos `expo-maps` y `expo-location`.

En Productos, tocar la imagen o nombre abre Editar producto. Permite editar nombre, precio, descripción, imagen principal, video, variantes con precios completos, disponibilidad y categorías. Guardar usa `save_mobile_product`, una operación atómica con validación de tienda y versión; las variantes retiradas se desactivan para conservar referencias históricas. La migración está en `supabase/migrations/20261130161337_mobile_product_editor.sql`. Los archivos se suben al bucket existente `images`; los límites son 10 MB por imagen y 25 MB por video.
