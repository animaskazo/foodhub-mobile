export function formatOrderDate(value) {
  if (!value) return 'Fecha no disponible';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible';
  const month = date.toLocaleDateString('es-CL', { month: 'long' });
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getDate()} de ${month.charAt(0).toUpperCase() + month.slice(1)} - ${hours % 12 || 12}:${minutes} ${hours < 12 ? 'am' : 'pm'}`;
}
