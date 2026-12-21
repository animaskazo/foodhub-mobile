import React from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { X } from 'lucide-react-native';
import Image from './SkeletonImage';

// Foto a pantalla completa sobre negro. En iOS se acerca con dos dedos (hasta 5x).
export default function PhotoViewer({ uri, onClose, label = 'Foto' }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  return <Modal visible animationType="fade" presentationStyle="overFullScreen" transparent={false} onRequestClose={onClose} statusBarTranslucent>
    <StatusBar style="light" />
    <View style={s.screen} accessibilityViewIsModal>
      <ScrollView style={s.screen} contentContainerStyle={{ width, height }} centerContent
        maximumZoomScale={5} minimumZoomScale={1} bouncesZoom pinchGestureEnabled
        showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
        <Image source={{ uri }} style={{ width, height }} contentFit="contain" accessibilityLabel={label} />
      </ScrollView>
      <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cerrar"
        style={({ pressed }) => [s.close, { top: insets.top + (Platform.OS === 'android' ? 12 : 8) }, pressed && { opacity: 0.6 }]}>
        <X size={22} color="#fff" strokeWidth={2.4} />
      </Pressable>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  close: { position: 'absolute', right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255, 255, 255, 0.18)', alignItems: 'center', justifyContent: 'center' },
});
