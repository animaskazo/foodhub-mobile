import { SCREEN_BACKGROUND } from './lib/surfaces';
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, usePathname } from 'expo-router';
import { MAIN_TABS } from './components/MainTabs';
import { supabase } from './lib/supabase';
import { getMyStore, clearStoreCache } from './lib/store';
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
      .then(async ({ user, org }) => {
        if (!current || user.id !== session.user.id) return;
        setStoreName(org.name);
        setStoreLogo(org.logo_url || null);
        if (user.user_metadata?.must_change_pin === true) return;
        const account = await rememberedLogin.save({ user, org });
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, backgroundColor: SCREEN_BACKGROUND },
  tabPage: { flex: 1, display: 'none' },
  tabPageActive: { display: 'flex' },
});
