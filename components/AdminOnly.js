import React, { useEffect } from 'react';
import { router } from 'expo-router';
import { peekMyStore } from '../lib/store';
import { isAdminRole } from '../lib/roles';

// Pantallas solo para administradores (owner, admin, manager). Un vendedor que llegue
// aquí (enlace o navegación antigua) vuelve al inicio. La RLS protege igual los datos.
export default function AdminOnly({ children }) {
  const staff = peekMyStore()?.staff;
  const allowed = !staff || isAdminRole(staff);
  useEffect(() => { if (!allowed) router.replace('/'); }, [allowed]);
  return allowed ? children : null;
}
