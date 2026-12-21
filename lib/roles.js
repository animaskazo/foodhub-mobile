// Roles de staff (enum staff_role del backend compartido con el POS web).
// Administradores: ven todo. El resto (cashier, waiter, kitchen) usa la app
// como vendedor: solo Vender y Pedidos.
export const ADMIN_ROLES = ['owner', 'admin', 'manager'];

// Mismos roles que la RLS de `shifts` (migración 20261205140000_shifts_seller_roles).
export const SHIFT_ROLES = ['owner', 'admin', 'manager', 'cashier', 'waiter', 'kitchen'];

export const ROLE_LABELS = {
  owner: 'Dueño',
  admin: 'Administrador',
  manager: 'Encargado',
  cashier: 'Vendedor',
  waiter: 'Garzón',
  kitchen: 'Cocina',
  driver: 'Repartidor',
};

const roleOf = staffOrRole => (typeof staffOrRole === 'string' ? staffOrRole : staffOrRole?.role) || null;

// Repartidor propio: solo ve y entrega los pedidos de reparto del local.
export const isDriverRole = staffOrRole => roleOf(staffOrRole) === 'driver';
export const isAdminRole = staffOrRole => ADMIN_ROLES.includes(roleOf(staffOrRole));
export const canManageShifts = staffOrRole => SHIFT_ROLES.includes(roleOf(staffOrRole));
export const roleLabel = staffOrRole => ROLE_LABELS[roleOf(staffOrRole)] || 'Equipo';
