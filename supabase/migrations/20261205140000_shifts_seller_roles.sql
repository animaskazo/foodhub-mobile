-- Caja: todos los roles que usan la app como vendedor (cashier, waiter, kitchen)
-- pueden abrir y cerrar caja, además de owner/admin/manager.
-- Reemplaza las policies de 069_shifts_cashier_policies (POS web), que solo incluían cashier.
begin;

drop policy if exists "Shifts can be created by organization admins" on public.shifts;
drop policy if exists "Shifts can be created by organization staff" on public.shifts;
create policy "Shifts can be created by organization staff"
on public.shifts for insert
with check (organization_id in (
  select organization_id from public.staff
  where id = auth.uid() and role::text in ('owner', 'admin', 'manager', 'cashier', 'waiter', 'kitchen')
));

drop policy if exists "Shifts can be updated by organization admins" on public.shifts;
drop policy if exists "Shifts can be updated by organization staff" on public.shifts;
create policy "Shifts can be updated by organization staff"
on public.shifts for update
using (organization_id in (
  select organization_id from public.staff
  where id = auth.uid() and role::text in ('owner', 'admin', 'manager', 'cashier', 'waiter', 'kitchen')
));

commit;
