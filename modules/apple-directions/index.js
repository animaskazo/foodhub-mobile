import { requireOptionalNativeModule } from 'expo';

// En iOS calcula la ruta con MapKit; en otras plataformas (o si el módulo no está
// en el build) devuelve null y el mapa muestra solo el destino.
const native = requireOptionalNativeModule('AppleDirections');

export async function drivingRoute(from, to) {
  if (!native || !from || !to) return null;
  return native.route(from.latitude, from.longitude, to.latitude, to.longitude);
}
