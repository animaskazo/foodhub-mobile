import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';

// Caja registradora con el estilo de Lucide (24×24, trazo redondeado): pantalla sobre un
// pie, ticket asomando, teclado y cajón. Lucide no trae un ícono de punto de venta.
export default function PosIcon({ size = 24, color = '#000', strokeWidth = 2 }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth}
    strokeLinecap="round" strokeLinejoin="round">
    <Rect x="4" y="2" width="9" height="5" rx="1" />
    <Path d="M8.5 7v3" />
    <Path d="M15.5 10V4.5h4V10" />
    <Path d="M5 10h14a1 1 0 0 1 1 .86L21 17H3l1-6.14A1 1 0 0 1 5 10z" />
    <Path d="M7 13.5h.01M10.33 13.5h.01M13.67 13.5h.01M17 13.5h.01" />
    <Rect x="2" y="17" width="20" height="5" rx="1" />
    <Path d="M10 19.5h4" />
  </Svg>;
}
