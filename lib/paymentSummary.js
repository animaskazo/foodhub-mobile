import { isRevenueOrderStatus } from './orderStatus';
// Sum recorded payments, including split payments, without counting an order
// twice within the same method. Pending/refunded payments are not revenue.
export function summarizePaymentMethods(orders) {
  const methods = new Map();
  for (const order of orders || []) {
    if (!isRevenueOrderStatus(order.status)) continue;
    const counted = new Set();
    for (const payment of order.payments || []) {
      const amount = Number(payment.amount);
      if (payment.status !== 'paid' || !Number.isFinite(amount) || amount <= 0) continue;
      const key = ['cash', 'card', 'transfer'].includes(payment.method) ? payment.method : 'other';
      if (!methods.has(key)) methods.set(key, { key, revenue: 0, count: 0 });
      const method = methods.get(key);
      method.revenue += amount;
      if (!counted.has(key)) { method.count += 1; counted.add(key); }
    }
  }
  const total = [...methods.values()].reduce((sum, method) => sum + method.revenue, 0);
  return [...methods.values()].map(method => ({
    ...method, percent: total ? Math.round(method.revenue / total * 100) : 0,
  })).sort((a, b) => b.revenue - a.revenue);
}
