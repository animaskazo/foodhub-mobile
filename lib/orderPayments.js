import { supabase } from './supabase';
import { getMyStore, invalidateOrdersCache } from './store';
import { manualPaymentPlan, paymentSnapshot } from './manualPayment';

const PAYMENT_ORDER = 'id, status, total, payments(id, method, status, amount, paid_at)';
const saving = new Set();
export async function getOrderPayment(orderId) {
  const { branchIds } = await getMyStore();
  if (!branchIds.length) throw new Error('No tienes acceso a este pedido.');
  const { data, error } = await supabase.from('orders').select(PAYMENT_ORDER)
    .eq('id', orderId).in('branch_id', branchIds).single();
  if (error || !data) throw new Error('No se pudo consultar el pago. Inténtalo de nuevo.');
  return data;
}

export async function recordOrderPayment(reviewed, method) {
  if (saving.has(reviewed.id)) throw new Error('Ya se está registrando este pago.');
  saving.add(reviewed.id);
  try {
    const current = await getOrderPayment(reviewed.id);
    if (paymentSnapshot(current) !== paymentSnapshot(reviewed)) throw new Error('El pedido o sus pagos cambiaron. Cierra y vuelve a abrir el registro de pago.');
    const plan = manualPaymentPlan(current, method);
    const patch = { method, amount: plan.amount, status: 'paid', paid_at: new Date().toISOString() };
    let query;
    if (plan.pending) {
      // Compare-and-set: another cashier or an online callback cannot overwrite this payment unnoticed.
      query = supabase.from('payments').update(patch).eq('id', plan.pending.id)
        .eq('order_id', current.id).eq('status', 'pending').eq('method', plan.pending.method).eq('amount', plan.pending.amount);
    } else {
      // Stable ID for the manual fallback: retries / two devices cannot insert it twice.
      query = supabase.from('payments').insert({ ...patch, id: current.id, order_id: current.id });
    }
    const { data, error } = await query.select('id, method, status, amount, paid_at').single();
    if (error || !data) throw new Error('No se pudo confirmar el registro. Cierra y revisa los pagos del pedido antes de reintentar.');
    await invalidateOrdersCache();
    return { id: current.id, payments: [...(current.payments || []).filter(payment => payment.id !== data.id), data] };
  } finally { saving.delete(reviewed.id); }
}
