import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { supabase } from '../lib/supabase';
import { checkSuperAdmin } from '../lib/superAdmin';

// Pantallas solo para super-admin. Si alguien llega sin serlo (enlace antiguo), vuelve al
// inicio. La RLS de la base protege igual los datos de otros negocios.
export default function SuperAdminOnly({ children }) {
  const [allowed, setAllowed] = useState(null);
  useEffect(() => {
    let live = true;
    supabase.auth.getSession()
      .then(({ data }) => checkSuperAdmin(data.session?.user?.id))
      .then(value => {
        if (!live) return;
        setAllowed(value);
        if (!value) router.replace('/');
      })
      .catch(() => { if (live) router.replace('/'); });
    return () => { live = false; };
  }, []);
  return allowed ? children : null;
}
