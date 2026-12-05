// Roles de staff (enum staff_role del backend compartido con el POS web).
// Administradores: ven todo. El resto (cashier, waiter, kitchen) usa la app
// como vendedor: solo Vender y Pedidos.
export const ADMIN_ROLES = ['owner', 'admin', 'manager'];

// Mismos roles que la RLS de `shifts` (migración 069_shifts_cashier_policies del POS web).
export const SHIFT_ROLES = ['owner', 'admin', 'manager', 'cashier'];

export const ROLE_LABELS = {
  owner: 'Dueño',
  admin: 'Administrador',
  manager: 'Encargado',
  cashier: 'Vendedor',
  waiter: 'Garzón',
  kitchen: 'Cocina',
};

const roleOf = staffOrRole => (typeof staffOrRole === 'string' ? staffOrRole : staffOrRole?.role) || null;

export const isAdminRole = staffOrRole => ADMIN_ROLES.includes(roleOf(staffOrRole));
export const canManageShifts = staffOrRole => SHIFT_ROLES.includes(roleOf(staffOrRole));
export const roleLabel = staffOrRole => ROLE_LABELS[roleOf(staffOrRole)] || 'Equipo';
