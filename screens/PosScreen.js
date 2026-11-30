import React from 'react';
import { StyleSheet, Keyboard } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import SellScreen from './SellScreen';

export default function PosScreen() {
  const pathname = usePathname();
  const goBack = () => {
    Keyboard.dismiss();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return <SafeAreaView style={styles.screen} edges={['top']}>
    <StatusBar style="dark" />
    <SellScreen active={pathname === '/pos'} onBack={goBack} />
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
});
