// Curva suave (Catmull-Rom → Bézier) que pasa por todos los puntos.
export function smoothPath(points) {
  if (points.length < 2) return '';
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2.x},${p2.y}`;
  }
  return d;
}

// Puntos de una serie dentro de un área (y invertida: más arriba = más valor).
// top/bottom dejan aire para la etiqueta del valor y el grosor de la línea.
export function seriesPoints(values, width, height, { top = 0, bottom = 0 } = {}) {
  if (!values.length || !width) return [];
  const max = Math.max(...values, 0);
  const span = Math.max(0, height - top - bottom);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values.map((value, index) => ({
    x: values.length > 1 ? index * step : width / 2,
    y: max ? top + (1 - value / max) * span : top + span,
  }));
}
