// Delivery and discounts are already included in orders.total.
// Subtract only the recorded VAT; never recalculate a rate or add delivery twice.
export function orderTotalSummary(order) {
  const amount = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
  const gross = amount(order.total);
  const vat = amount(order.tax_amount);
  const shipping = order.delivery_type || order.order_type;
  const deliveryLabel = { delivery: 'Delivery', pickup: 'Retiro en local', dine_in: 'En local', takeaway: 'Para llevar' }[shipping] || 'Sin especificar';
  return { totalWithoutVat: Math.max(0, gross - vat), deliveryFee: amount(order.delivery_fee), deliveryLabel };
}
