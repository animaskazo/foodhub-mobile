import { Bike, Building, ChartColumn, LayoutDashboard, ReceiptText, Tags, Wallet } from 'lucide-react-native';
import { peekMyStore } from '../lib/store';
import { peekSuperAdmin } from '../lib/superAdmin';
export const MAIN_TABS = [
  { id: 'dashboard', label: 'Resumen', Icon: LayoutDashboard },
  { id: 'sales', label: 'Pedidos', Icon: ReceiptText },
  { id: 'products', label: 'Productos', Icon: Tags },
  { id: 'reports', label: 'Reportes', Icon: ChartColumn },
  { id: 'expenses', label: 'Gastos', Icon: Wallet },
];

// Vendedor (cashier, waiter, kitchen): solo Pedidos; el punto de venta se abre con el botón azul, igual que el admin.
// Repartidor: su resumen del día y los repartos. Sin POS.
export const DRIVER_TABS = [
  { id: 'home', label: 'Resumen', Icon: LayoutDashboard },
  { id: 'deliveries', label: 'Delivery', Icon: Bike },
];

export const SELLER_TABS = [
  { id: 'sales', label: 'Pedidos', Icon: ReceiptText },
];

// Solo super-admin: todos los negocios de la plataforma. No es pestaña: flota sobre el POS.
export const PLATFORM_TAB = { id: 'platform', label: 'Negocios', Icon: Building };

// Super-admin ya verificado al entrar (lectura síncrona del caché).
export const isSuperAdminCached = () => peekSuperAdmin(peekMyStore()?.user?.id) === true;

// Pestañas de un administrador (Negocios va aparte, en el botón flotante).
export const adminTabs = () => MAIN_TABS;
