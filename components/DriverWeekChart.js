import React, { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { ACCENT_BLUE } from '../lib/colors';
import { seriesPoints, smoothPath } from '../lib/chart';

const LABELS_HEIGHT = 18;
const TOP = 18;     // aire para el número sobre cada punto
const BOTTOM = 6;   // la línea no toca el borde

// Entregas de los últimos 7 días como una curva suave con área degradada.
// Ocupa el 12 % del alto de la pantalla (incluidas las iniciales de los días).
// Hoy, al final, va marcado con un punto y su número en negrita.
export default function DriverWeekChart({ days }) {
  const { height: screenHeight } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const total = Math.round(Math.min(120, Math.max(84, screenHeight * 0.12)));
  const chartHeight = total - LABELS_HEIGHT;
  const inset = 14; // el primer y el último punto no quedan cortados
  const points = width ? seriesPoints(days.map(day => day.count), width - inset * 2, chartHeight, { top: TOP, bottom: BOTTOM })
    .map(point => ({ ...point, x: point.x + inset })) : [];
  const line = smoothPath(points);
  const sum = days.reduce((acc, day) => acc + day.count, 0);
  const best = days.reduce((top, day) => (day.count > top.count ? day : top), days[0]);
  const label = `Entregas de los últimos 7 días: ${sum}. ${days.map(day => `${day.today ? 'hoy' : day.label} ${day.count}`).join(', ')}.`
    + (best.count ? ` Mejor día con ${best.count}.` : '');

  return <View style={[s.wrap, { height: total }]} onLayout={event => setWidth(event.nativeEvent.layout.width)}
    accessible accessibilityRole="image" accessibilityLabel={label}>
    {width > 0 && <Svg width={width} height={chartHeight}>
      <Defs>
        <LinearGradient id="weekArea" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={ACCENT_BLUE} stopOpacity="0.22" />
          <Stop offset="1" stopColor={ACCENT_BLUE} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Path d={`${line} L${points[points.length - 1].x},${chartHeight} L${points[0].x},${chartHeight} Z`} fill="url(#weekArea)" />
      <Path d={line} fill="none" stroke={ACCENT_BLUE} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      {points.map((point, index) => {
        const day = days[index];
        return <React.Fragment key={day.date.toISOString()}>
          {day.today && <Circle cx={point.x} cy={point.y} r={4.5} fill="#fff" stroke={ACCENT_BLUE} strokeWidth={2.5} />}
          <SvgText x={point.x} y={point.y - 8} textAnchor="middle" fontSize={day.today ? 13 : 11}
            fontWeight={day.today ? '700' : '500'} fill={day.today ? '#000' : '#8E8E93'}>{day.count}</SvgText>
        </React.Fragment>;
      })}
    </Svg>}
    <View style={[s.labels, { paddingHorizontal: inset - 10 }]}>
      {days.map(day => <Text key={day.date.toISOString()} style={[s.day, day.today && s.dayToday]}>{day.today ? 'Hoy' : day.label}</Text>)}
    </View>
  </View>;
}

const s = StyleSheet.create({
  wrap: { width: '100%', marginTop: 4, marginBottom: 8 },
  labels: { height: LABELS_HEIGHT, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  day: { width: 20, textAlign: 'center', fontSize: 12, fontWeight: '500', color: '#8E8E93' },
  dayToday: { width: 32, marginHorizontal: -6, color: ACCENT_BLUE, fontWeight: '700' },
});
