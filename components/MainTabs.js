import { Building, ChartColumn, LayoutDashboard, ReceiptText, Tags } from 'lucide-react-native';
export const MAIN_TABS = [
  { id: 'dashboard', label: 'Resumen', Icon: LayoutDashboard },
  { id: 'sales', label: 'Pedidos', Icon: ReceiptText },
  { id: 'reports', label: 'Reportes', Icon: ChartColumn },
  { id: 'products', label: 'Productos', Icon: Tags },
];

// Vendedor (cashier, waiter, kitchen): solo Pedidos; el punto de venta se abre con el botón azul, igual que el admin.
export const SELLER_TABS = [
  { id: 'sales', label: 'Pedidos', Icon: ReceiptText },
];

// Solo super-admin: todos los negocios de la plataforma.
export const PLATFORM_TAB = { id: 'platform', label: 'Negocios', Icon: Building };
