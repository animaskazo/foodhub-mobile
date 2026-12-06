import { Platform } from 'react-native';
import { supabase } from './supabase';
import { dayKey, emptyDay, summarizeToday } from './todaySummary';

// Alimenta el widget "Hoy en FoodHub" (widgets/TodaySales.js). Solo iOS.
// Se llama al abrir la app, al volver a primer plano y con cada cambio de
// pedidos por Realtime (App.js). Agrupa llamadas seguidas en una sola consulta.
//
// Ojo: el módulo nativo ExpoWidgets no existe en Expo Go ni en compilaciones
// hechas antes de agregar el widget. Si se hace require igual, Metro reporta el
// error como fatal (el try/catch no alcanza a atraparlo) y la app se cae al
// abrir. Por eso primero se pregunta si el módulo nativo está disponible.
let widget;
const getWidget = () => {
  if (Platform.OS !== 'ios') return null;
  if (widget === undefined) {
    widget = null;
    try {
      const { requireOptionalNativeModule } = require('expo');
      if (requireOptionalNativeModule('ExpoWidgets')) {
        widget = require('../widgets/TodaySales').default ?? null;
      }
    } catch { widget = null; }
  }
  return widget;
};

// iOS guarda las props del widget en UserDefaults (App Group), que no acepta null:
// un null bota la app ("Attempt to set a non-property-list object"). Se limpian aquí.
const plist = value => Array.isArray(value) ? value.map(plist)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, v]) => v != null).map(([k, v]) => [k, plist(v)]))
  : value;

const nextMidnight = now => new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

let running = null;
let again = false;
// El widget no puede descargar imágenes: la app guarda el logo del negocio en la
// carpeta compartida (App Group) y le pasa la ruta local. Si falla, el widget usa el ícono.
let logoCache = { url: null, path: '' };
const hashOf = text => { let h = 5381; for (let i = 0; i < text.length; i += 1) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };
async function localLogo(url) {
  if (!url) return '';
  if (logoCache.url === url && logoCache.path) return logoCache.path;
  try {
    const { widgetsDirectory } = require('expo-widgets');
    if (!widgetsDirectory) return '';
    const FileSystem = require('expo-file-system/legacy');
    const dest = `${widgetsDirectory.replace(/\/?$/, '/')}logo-${hashOf(url)}`;
    const info = await FileSystem.getInfoAsync(dest);
    if (!info.exists) {
      const result = await FileSystem.downloadAsync(url, dest);
      const type = String(result.headers?.['Content-Type'] || result.headers?.['content-type'] || '');
      // Solo imágenes que iOS sabe dibujar (no SVG); si no, el widget muestra el ícono.
      if (result.status !== 200 || (type && !/image\/(png|jpe?g|webp|heic|gif)/i.test(type))) {
        await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => {});
        return '';
      }
    }
    logoCache = { url, path: dest };
    return dest;
  } catch { return ''; }
}

export function refreshTodayWidget({ branchIds, business, logo }) {
  if (!getWidget() || !branchIds?.length) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const { data, error } = await supabase.from('orders')
        .select('id, order_number, total, status, created_at, order_type, delivery_type')
        .in('branch_id', branchIds)
        .gte('created_at', start.toISOString()).lt('created_at', nextMidnight(now).toISOString())
        .order('created_at', { ascending: false }).limit(1000);
      if (error) throw error;
      const props = summarizeToday(data, { business, now });
      props.logo = await localLogo(logo);
      // Hoy con los datos reales; a medianoche, el día nuevo en cero.
      getWidget().updateTimeline([
        { date: now, props: plist(props) },
        { date: nextMidnight(now), props: plist(emptyDay(props, nextMidnight(now))) },
      ]);
    } catch {
      // Sin red: el widget conserva lo último que tenía.
    } finally {
      running = null;
      if (again) { again = false; refreshTodayWidget({ branchIds, business, logo }); }
    }
  })();
  return running;
}

// Al cerrar sesión, el widget no debe seguir mostrando ventas del negocio.
export function clearTodayWidget() {
  const w = getWidget();
  if (!w) return;
  try {
    w.updateSnapshot({ day: dayKey(new Date()), revenue: 0, orders: 0, business: '', updatedAt: '', signedOut: true, channels: [], recent: [] });
  } catch {}
}
