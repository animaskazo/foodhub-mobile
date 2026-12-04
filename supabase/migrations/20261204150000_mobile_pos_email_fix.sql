-- Corrige 20261204120000: orders.order_type es el enum public.order_type, no text,
-- así que pos_receipts.order_channel(text, text) no se encontraba y el cobro fallaba.
-- Además, los correos nunca bloquean un cobro ni un cambio de estado: si algo de la
-- parte de correos falla, se registra un aviso y el pago o el estado se guardan igual.
begin;

-- Variante que recibe el enum; delega en la versión de texto.
create or replace function pos_receipts.order_channel(delivery_type text, order_type public.order_type)
returns text language sql immutable set search_path = '' as $$
  select pos_receipts.order_channel(delivery_type, order_type::text)
$$;

-- La venta se registra siempre (la necesita "Venta confirmada"); el aviso, solo si su canal lo tiene.
create or replace function pos_receipts.on_payment() returns trigger language plpgsql security definer
set search_path = '' as $$
declare org uuid; channel text;
begin
  insert into pos_receipts.sales(order_id) values(new.order_id) on conflict do nothing;
  begin
    select o.organization_id, pos_receipts.order_channel(o.delivery_type, o.order_type::text) into org, channel
      from public.orders o where o.id = new.order_id;
    if pos_receipts.email_enabled(org, 'sale_notification', channel) then
      insert into pos_receipts.mail values(new.order_id,'sale_notification',now()+interval '5 minutes',null)
        on conflict do nothing;
    end if;
  exception when others then
    raise warning 'mobile_pos on_payment: correo omitido para %: %', new.order_id, sqlerrm;
  end;
  return new;
end $$;

-- Pedido listo: ventas de la app con correo del cliente y canal con el aviso activo.
create or replace function pos_receipts.on_order_ready() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  begin
    if exists (select 1 from pos_receipts.sales s where s.order_id = new.id and s.customer_email is not null)
      and pos_receipts.email_enabled(new.organization_id, 'order_ready',
        pos_receipts.order_channel(new.delivery_type, new.order_type::text)) then
      insert into pos_receipts.mail values(new.id,'order_ready',now(),null) on conflict do nothing;
      perform pos_receipts.dispatch(new.id);
    end if;
  exception when others then
    raise warning 'mobile_pos on_order_ready: correo omitido para %: %', new.id, sqlerrm;
  end;
  return new;
end $$;

commit;
