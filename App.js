import { SCREEN_BACKGROUND } from './lib/surfaces';
import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, usePathname } from 'expo-router';
import { MAIN_TABS, SELLER_TABS } from './components/MainTabs';
import { supabase } from './lib/supabase';
import { getMyStore, clearStoreCache, peekMyStore } from './lib/store';
import { isAdminRole } from './lib/roles';
import BusinessProfile from './components/BusinessProfile';
import CreatePin from './components/CreatePin';
import TabBar from './components/TabBar';
import LoginScreen from './screens/LoginScreen';
import { rememberedLogin } from './lib/rememberedLogin';
import DashboardScreen from './screens/DashboardScreen';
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
  useEffect(() => {
    if (['dashboard', 'sales'].includes(section)) setTab(section);
    if (section === 'sell') {
      router.setParams({ section: 'dashboard' });
      router.navigate('/pos');
    }
  }, [section]);
  // Rol del usuario: decide la interfaz. Administradores ven todo; el resto, Vender y Pedidos.
  const [role, setRole] = useState(() => peekMyStore()?.staff?.role || null);
  const [profileOpen, setProfileOpen] = useState(false);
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
        setRole(null);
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
    getMyStore()
      .then(async ({ user, org, staff }) => {
        if (!current || user.id !== session.user.id) return;
        setRole(staff?.role || 'cashier');
        setStoreName(org.name);
        setStoreLogo(org.logo_url || null);
        if (user.user_metadata?.must_change_pin === true) return;
        const account = await rememberedLogin.save({ user, org, staff });
        if (current && account) setRememberedAccount(account);
      })
      .catch(() => {
        if (!current) return;
        setStoreName('');
        setStoreLogo(null);
      });
    return () => { current = false; };
  }, [session]);

  if (checking) {
    return <LoginSkeleton />;
  }

  if (!session) return <LoginScreen rememberedAccount={rememberedAccount} onForgetAccount={() => setRememberedAccount(null)} />;

  // Primer ingreso con PIN temporal: crear el PIN propio antes de usar la app (como en la web).
  if (session.user?.user_metadata?.must_change_pin === true) {
    return <SafeAreaProvider><CreatePin name={session.user.user_metadata?.full_name} /></SafeAreaProvider>;
  }

  if (!role) return <View style={[styles.body, styles.center]}><ActivityIndicator color="#8E8E93" /></View>;

  if (!isAdminRole(role)) {
    const handleLogout = async () => {
      setProfileOpen(false);
      clearStoreCache();
      await supabase.auth.signOut();
    };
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
        <TabBar tabs={MAIN_TABS} active={tab} onChange={(id) => {
          if (id === 'products') router.push('/products');
          else { setTab(id); router.setParams({ section: id }); }
        }} />
      </View>
    </SafeAreaView>
    </SafeAreaProvider>
  );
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
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  tabPage: { flex: 1, display: 'none' },
  tabPageActive: { display: 'flex' },
});
