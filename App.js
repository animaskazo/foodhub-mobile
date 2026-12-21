import { SCREEN_BACKGROUND } from './lib/surfaces';
import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ActivityIndicator, Text, Pressable } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, usePathname } from 'expo-router';
import { DRIVER_TABS, MAIN_TABS, SELLER_TABS } from './components/MainTabs';
import DriverHomeScreen from './screens/DriverHomeScreen';
import { supabase } from './lib/supabase';
import { getMyStore, clearStoreCache, peekMyStore } from './lib/store';
import { isAdminRole, isDriverRole } from './lib/roles';
import BusinessProfile from './components/BusinessProfile';
import CreatePin from './components/CreatePin';
import { takeLoginMethod } from './lib/pin';
import { refreshTodayWidget, clearTodayWidget } from './lib/todayWidget';
import { useOrdersRealtime } from './lib/useOrdersRealtime';
import { useNewOrderAlerts } from './lib/newOrderAlerts';
import TabBar from './components/TabBar';
import LoginScreen from './screens/LoginScreen';
import { rememberedLogin } from './lib/rememberedLogin';
import DashboardScreen from './screens/DashboardScreen';
import ReportsScreen from './screens/ReportsScreen';
import PlatformScreen from './screens/PlatformScreen';
import ExpensesScreen from './screens/ExpensesScreen';
import { checkSuperAdmin, clearSuperAdmin, peekSuperAdmin } from './lib/superAdmin';
import SalesScreen from './screens/SalesScreen';
import { LoginSkeleton } from './components/Skeleton';

export default function App() {
  const { section } = useLocalSearchParams();
  const pathname = usePathname();
  const focused = pathname === '/';
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [rememberedAccount, setRememberedAccount] = useState(null);
  const [tab, setTab] = useState(section === 'sales' ? 'sales' : 'dashboard');
  // Repartidor: Resumen (principal) y Repartos.
  const [driverTab, setDriverTab] = useState('home');
  useEffect(() => {
    if (['dashboard', 'sales', 'reports', 'expenses', 'platform'].includes(section)) setTab(section);
    if (section === 'sell') {
      router.setParams({ section: 'dashboard' });
      router.navigate('/pos');
    }
  }, [section]);
  // Rol del usuario: decide la interfaz. Administradores ven todo; el resto, Vender y Pedidos.
  const [role, setRole] = useState(() => peekMyStore()?.staff?.role || null);
  // Super-admin de la plataforma: suma la pestaña Negocios (todos los negocios, solo lectura).
  const [superAdmin, setSuperAdmin] = useState(() => peekSuperAdmin(peekMyStore()?.user?.id) === true);
  const [profileOpen, setProfileOpen] = useState(false);
  // Mensaje para la pantalla de ingreso (p. ej. cuenta desactivada) y error al cargar el negocio.
  const [loginNotice, setLoginNotice] = useState('');
  const [storeError, setStoreError] = useState('');
  const [storeAttempt, setStoreAttempt] = useState(0);
  // Negocio conectado, para alimentar el widget "Hoy en FoodHub".
  const [widgetStore, setWidgetStore] = useState(null);
  const sellerLanded = useRef(false);
  const [storeName, setStoreName] = useState('');
  const [storeLogo, setStoreLogo] = useState(null);

  useEffect(() => {
    let mounted = true;
    Promise.all([supabase.auth.getSession(), rememberedLogin.read()]).then(([{ data }, account]) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setRememberedAccount(account);
      setChecking(false);
    }).catch(() => { if (mounted) setChecking(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (!s) {
        clearStoreCache();
        clearTodayWidget();
        setWidgetStore(null);
        setRole(null);
        setSuperAdmin(false);
        clearSuperAdmin();
        setProfileOpen(false);
        sellerLanded.current = false;
        setTab('dashboard');
        setStoreName('');
        setStoreLogo(null);
      }
    });
    return () => { mounted = false; sub.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!session) return;
    let current = true;
    setStoreError('');
    getMyStore()
      .then(async ({ user, org, staff }) => {
        if (!current || user.id !== session.user.id) return;
        // Cuenta desactivada por el administrador: se cierra la sesión antes de mostrar nada.
        if (staff?.is_active === false) {
          setLoginNotice('Cuenta desactivada. Habla con tu administrador.');
          await supabase.auth.signOut();
          return;
        }
        setLoginNotice('');
        setRole(staff?.role || 'cashier');
        checkSuperAdmin(user.id).then(value => { if (current) setSuperAdmin(value); });
        const { branchIds } = await getMyStore();
        if (current) setWidgetStore({ organizationId: org.id, branchIds, business: org.name, logo: org.logo_url || null });
        setStoreName(org.name);
        setStoreLogo(org.logo_url || null);
        // La metadata va en la sesión (se actualiza al crear el PIN); la del caché puede estar vieja.
        if (session.user?.user_metadata?.must_change_pin === true) return;
        const method = takeLoginMethod();
        const previous = method === null ? await rememberedLogin.read() : null;
        const pin = method ?? (previous?.userId === user.id ? previous.pin : undefined);
        const account = await rememberedLogin.save({ user, org, staff, pin });
        if (current && account) setRememberedAccount(account);
      })
      .catch(err => {
        if (!current) return;
        setStoreName('');
        setStoreLogo(null);
        setStoreError(/sin local|no encontrado|PGRST116/i.test(String(err?.message || ''))
          ? 'Tu usuario no tiene un local asignado. Habla con tu administrador.'
          : 'No se pudo cargar tu negocio. Revisa la conexión.');
      });
    return () => { current = false; };
  }, [session, storeAttempt]);

  // Widget: al cargar el negocio, al volver a la app y con cada cambio de pedidos o pagos.
  useEffect(() => { if (widgetStore) refreshTodayWidget(widgetStore); }, [widgetStore]);
  useOrdersRealtime({
    organizationId: widgetStore?.organizationId,
    enabled: !!widgetStore,
    onChange: () => widgetStore && refreshTodayWidget(widgetStore),
    debounceMs: 1500,
    fallbackMs: 5 * 60 * 1000,
  });

  // Aviso de pedido nuevo (tienda online y WhatsApp) sobre cualquier pantalla.
  useNewOrderAlerts({ organizationId: widgetStore?.organizationId, branchIds: widgetStore?.branchIds, enabled: !!session && !!widgetStore && !isDriverRole(role) });

  if (checking) {
    return <LoginSkeleton />;
  }

  if (!session) return <LoginScreen rememberedAccount={rememberedAccount} notice={loginNotice}
    onForgetAccount={() => setRememberedAccount(null)} />;

  if (!role) return <View style={[styles.body, styles.center]}>
    {storeError ? <StoreError message={storeError} onRetry={() => setStoreAttempt(n => n + 1)} /> : <ActivityIndicator color="#8E8E93" />}
  </View>;

  // Primer ingreso con PIN temporal (lo genera el admin al crear o resetear al vendedor):
  // crear el PIN propio antes de usar la app, como en la web.
  if (session.user?.user_metadata?.must_change_pin === true) {
    return <SafeAreaProvider><CreatePin name={session.user.user_metadata?.full_name} /></SafeAreaProvider>;
  }

  if (!isAdminRole(role)) {
    const handleLogout = async () => {
      setProfileOpen(false);
      clearStoreCache();
      await supabase.auth.signOut();
    };
    // Repartidor: sin POS. Abre en su resumen del día y cambia a Repartos con la barra.
    if (isDriverRole(role)) return (
      <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar style="dark" />
        <View style={styles.body}>
          <View style={[styles.tabPage, driverTab === 'home' && styles.tabPageActive]}>
            <DriverHomeScreen active={focused && driverTab === 'home'} onProfile={() => setProfileOpen(true)}
              onOpenDeliveries={() => setDriverTab('deliveries')} />
          </View>
          <View style={[styles.tabPage, driverTab === 'deliveries' && styles.tabPageActive]}>
            <SalesScreen active={focused && driverTab === 'deliveries'} driver onProfile={() => setProfileOpen(true)} />
          </View>
          <TabBar tabs={DRIVER_TABS} active={driverTab} onChange={setDriverTab} superAdmin={false} pos={false} />
        </View>
        <BusinessProfile visible={profileOpen} onClose={() => setProfileOpen(false)} onLogout={handleLogout} />
      </SafeAreaView>
      </SafeAreaProvider>
    );
    return (
      <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar style="dark" />
        <SellerLanding focused={focused} landed={sellerLanded} />
        <View style={styles.body}>
          <SalesScreen active={focused} onProfile={() => setProfileOpen(true)} />
          <TabBar tabs={SELLER_TABS} active="sales" onChange={() => {}} />
        </View>
        <BusinessProfile visible={profileOpen} onClose={() => setProfileOpen(false)} onLogout={handleLogout} />
      </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
    <SafeAreaView style={styles.container} edges={tab === 'dashboard' ? [] : ['top']}>
      <StatusBar style="dark" />
      <View style={styles.body}>
        {/* Tabs siempre montados: cambiar de tab no desmonta ni refetchea
            con spinner, solo muestra lo cacheado y revalida por detrás. */}
        <View style={[styles.tabPage, tab === 'dashboard' && styles.tabPageActive]}>
          <DashboardScreen
            storeName={storeName}
            storeLogo={storeLogo}
            onLogout={() => setSession(null)}
            onSell={() => router.navigate('/pos')}
            active={focused && tab === 'dashboard'}
          />
        </View>
        <View style={[styles.tabPage, tab === 'sales' && styles.tabPageActive]}>
          <SalesScreen active={focused && tab === 'sales'} />
        </View>
        <View style={[styles.tabPage, tab === 'reports' && styles.tabPageActive]}>
          <ReportsScreen active={focused && tab === 'reports'} />
        </View>
        <View style={[styles.tabPage, tab === 'expenses' && styles.tabPageActive]}>
          <ExpensesScreen active={focused && tab === 'expenses'} />
        </View>
        {superAdmin && <View style={[styles.tabPage, tab === 'platform' && styles.tabPageActive]}>
          <PlatformScreen active={focused && tab === 'platform'} />
        </View>}
        <TabBar tabs={MAIN_TABS} superAdmin={superAdmin} active={tab} onChange={(id) => {
          if (id === 'products') router.push('/products');
          else { setTab(id); router.setParams({ section: id }); }
        }} />
      </View>
    </SafeAreaView>
    </SafeAreaProvider>
  );
}

function StoreError({ message, onRetry }) {
  return <View style={styles.storeError}>
    <Text style={styles.storeErrorText}>{message}</Text>
    <Pressable onPress={onRetry} accessibilityRole="button" style={styles.storeErrorButton}><Text style={styles.storeErrorButtonText}>Reintentar</Text></Pressable>
    <Pressable onPress={() => supabase.auth.signOut()} accessibilityRole="button" style={styles.storeErrorLink}><Text style={styles.storeErrorLinkText}>Cerrar sesión</Text></Pressable>
  </View>;
}

// El vendedor entra directo a Vender una vez por sesión; al volver queda en Pedidos.
function SellerLanding({ focused, landed }) {
  useEffect(() => {
    if (!focused || landed.current) return;
    landed.current = true;
    router.navigate('/pos');
  }, [focused, landed]);
  return null;
}

const styles = StyleSheet.create({
  storeError: { alignItems: 'center', paddingHorizontal: 32, gap: 12 },
  storeErrorText: { fontSize: 16, lineHeight: 22, color: '#3A3A3C', textAlign: 'center' },
  storeErrorButton: { minHeight: 48, paddingHorizontal: 28, borderRadius: 24, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  storeErrorButtonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  storeErrorLink: { minHeight: 44, justifyContent: 'center' },
  storeErrorLinkText: { fontSize: 15, fontWeight: '600', color: '#6E6E73' },
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  tabPage: { flex: 1, display: 'none' },
  tabPageActive: { display: 'flex' },
});
