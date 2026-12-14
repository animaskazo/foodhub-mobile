import { ChartColumn, LayoutDashboard, ReceiptText, Tags } from 'lucide-react-native';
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
