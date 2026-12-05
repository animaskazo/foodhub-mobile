import { LayoutDashboard, ReceiptText, ShoppingBag, Tags } from 'lucide-react-native';
export const MAIN_TABS = [
  { id: 'dashboard', label: 'Resumen', Icon: LayoutDashboard },
  { id: 'sales', label: 'Pedidos', Icon: ReceiptText },
  { id: 'products', label: 'Productos', Icon: Tags },
];

// Vendedor (cashier, waiter, kitchen): solo vender y ver pedidos.
export const SELLER_TABS = [
  { id: 'sell', label: 'Vender', Icon: ShoppingBag },
  { id: 'sales', label: 'Pedidos', Icon: ReceiptText },
];
