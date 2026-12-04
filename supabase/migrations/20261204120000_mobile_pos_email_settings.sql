-- Preferencias de correo del negocio para las ventas del POS móvil, por canal.
-- Se guardan en organizations.settings -> 'emails':
--   sale_notification_channels  text[]  canales con aviso de venta al negocio (por defecto todos)
--   sale_notification_to        text    destino del aviso; vacío = correo del dueño
--   customer_receipt_channels   text[]  canales con confirmación al cliente (por defecto delivery y retiro)
--   order_ready_channels        text[]  canales con aviso de pedido listo (por defecto delivery y retiro)
-- Canales: 'delivery', 'pickup' (retiro), 'local' (mesa o mostrador). Una lista
-- vacía apaga ese correo. Aplican solo a ventas cobradas desde la app
-- (pos_receipts); la tienda online y el POS web no cambian.
begin;

-- Canal de una venta del POS móvil.
create or replace function pos_receipts.order_channel(delivery_type text, order_type text)
returns text language sql immutable set search_path = '' as $$
  select case when delivery_type = 'delivery' then 'delivery'
    when delivery_type = 'local' or order_type = 'table' then 'local'
    else 'pickup' end
$$;

-- Canales configurados para un correo; sin configurar, los valores por defecto.
create or replace function pos_receipts.email_channels(org uuid, pref text)
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select array(select jsonb_array_elements_text(o.settings -> 'emails' -> (pref || '_channels')))
       from public.organizations o
       where o.id = org and jsonb_typeof(o.settings -> 'emails' -> (pref || '_channels')) = 'array'),
    case when pref = 'sale_notification' then array['delivery', 'pickup', 'local']
      else array['delivery', 'pickup'] end)
$$;

create or replace function pos_receipts.email_enabled(org uuid, pref text, channel text)
returns boolean language sql stable security definer set search_path = '' as $$
  select channel = any(pos_receipts.email_channels(org, pref))
$$;

-- Deja solo canales válidos, sin repetir y en orden fijo.
create or replace function pos_receipts.clean_channels(value jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(value) is distinct from 'array' then raise exception 'Configuración inválida'; end if;
  if exists (select 1 from jsonb_array_elements_text(value) v where v not in ('delivery', 'pickup', 'local')) then
    raise exception 'Canal inválido';
  end if;
  return (select coalesce(jsonb_agg(c order by array_position(array['delivery', 'pickup', 'local'], c)), '[]'::jsonb)
    from (select distinct v as c from jsonb_array_elements_text(value) v) channels);
end $$;

-- Guarda las preferencias sin tocar el resto de settings (turnos, zonas, etc.).
-- Lo que no viene en prefs conserva su valor actual.
create or replace function public.set_email_settings(prefs jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare org uuid; merged jsonb; destination text; clean jsonb;
begin
  select st.organization_id into org from public.staff st
    where st.id = auth.uid() and st.role in ('owner', 'manager', 'admin') limit 1;
  if org is null then raise exception 'Sin permiso para cambiar la configuración'; end if;
  if jsonb_typeof(prefs) is distinct from 'object' then raise exception 'Configuración inválida'; end if;

  select jsonb_build_object(
      'sale_notification_channels', to_jsonb(pos_receipts.email_channels(org, 'sale_notification')),
      'customer_receipt_channels', to_jsonb(pos_receipts.email_channels(org, 'customer_receipt')),
      'order_ready_channels', to_jsonb(pos_receipts.email_channels(org, 'order_ready')),
      'sale_notification_to', o.settings -> 'emails' -> 'sale_notification_to')
    into merged from public.organizations o where o.id = org for update;
  merged := merged || prefs;

  destination := nullif(trim(merged ->> 'sale_notification_to'), '');
  if destination is not null and (length(destination) > 254
    or destination !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'Correo inválido';
  end if;

  clean := jsonb_build_object(
    'sale_notification_channels', pos_receipts.clean_channels(merged -> 'sale_notification_channels'),
    'sale_notification_to', destination,
    'customer_receipt_channels', pos_receipts.clean_channels(merged -> 'customer_receipt_channels'),
    'order_ready_channels', pos_receipts.clean_channels(merged -> 'order_ready_channels'));

  update public.organizations
    set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('emails', clean)
    where id = org;
  return clean;
end $$;
revoke all on function public.set_email_settings(jsonb) from public, anon;
grant execute on function public.set_email_settings(jsonb) to authenticated;
revoke all on function pos_receipts.email_channels(uuid, text) from public, anon, authenticated;
revoke all on function pos_receipts.email_enabled(uuid, text, text) from public, anon, authenticated;
revoke all on function pos_receipts.clean_channels(jsonb) from public, anon, authenticated;

alter table pos_receipts.mail drop constraint if exists mail_kind_check;
alter table pos_receipts.mail add constraint mail_kind_check
  check (kind in ('sale_notification', 'order_confirmed', 'order_ready'));

-- La venta se registra siempre (la necesita "Venta confirmada"); el aviso, solo si su canal lo tiene.
create or replace function pos_receipts.on_payment() returns trigger language plpgsql security definer
set search_path = '' as $$
declare org uuid; channel text;
begin
  insert into pos_receipts.sales(order_id) values(new.order_id) on conflict do nothing;
  select o.organization_id, pos_receipts.order_channel(o.delivery_type, o.order_type) into org, channel
    from public.orders o where o.id = new.order_id;
  if pos_receipts.email_enabled(org, 'sale_notification', channel) then
    insert into pos_receipts.mail values(new.order_id,'sale_notification',now()+interval '5 minutes',null)
      on conflict do nothing;
  end if;
  return new;
end $$;

-- Igual que antes, más: respeta las preferencias al momento de enviar, usa el
-- destino configurado del aviso y agrega el correo de pedido listo.
-- request_id = 0 marca un envío omitido por configuración.
create or replace function pos_receipts.dispatch(due_order uuid default null) returns void language plpgsql security definer
set search_path = '' as $$
declare job record; payload jsonb; recipient text; destination text; org_id uuid; channel text; req bigint; endpoint text; api_key text;
  pref text;
begin
  select decrypted_secret into endpoint from vault.decrypted_secrets where name='foodhub_pos_mail_url';
  select decrypted_secret into api_key from vault.decrypted_secrets where name='foodhub_pos_mail_public_key';
  if endpoint is null or api_key is null then return; end if;
  for job in select * from pos_receipts.mail where request_id is null and due_at <= now()
    and (due_order is null or order_id=due_order) order by due_at limit 50 for update skip locked
  loop
    select o.organization_id, pos_receipts.order_channel(o.delivery_type, o.order_type),
        nullif(trim(org.settings -> 'emails' ->> 'sale_notification_to'), '')
      into org_id, channel, destination
      from public.orders o join public.organizations org on org.id=o.organization_id where o.id=job.order_id;
    pref := case job.kind when 'sale_notification' then 'sale_notification'
      when 'order_confirmed' then 'customer_receipt' else 'order_ready' end;
    if not pos_receipts.email_enabled(org_id, pref, channel) then
      update pos_receipts.mail set request_id=0 where order_id=job.order_id and kind=job.kind;
      continue;
    end if;

    select jsonb_build_object('order_id',o.id,'order_number',o.order_number,'total',o.total,'subtotal',o.subtotal,
      'discount_amount',o.discount_amount,'delivery_fee',o.delivery_fee,'delivery_type',o.delivery_type,
      'order_type',o.order_type,
      'channel','POS','customer_name',o.customer_name,'customer_phone',o.customer_phone,
      'payment_method',(select p.method from public.payments p where p.order_id=o.id and p.status='paid' limit 1),
      -- Sin id del negocio, send-email no reemplaza el destino configurado por el correo del dueño.
      'organization',jsonb_build_object('id',case when job.kind='sale_notification' and destination is not null then null else org.id end,
        'name',org.name,'email',to_jsonb(org)->>'email','logo_url',to_jsonb(org)->>'logo_url'),
      'branch',jsonb_build_object('name',b.name,'address',to_jsonb(b)->>'address'),
      'items',(select jsonb_agg(jsonb_build_object('product_name',i.product_name,'quantity',i.quantity,'total_price',i.total_price)) from public.order_items i where i.order_id=o.id)),
      case when job.kind='sale_notification' then coalesce(destination, to_jsonb(org)->>'email') else s.customer_email end
    into payload,recipient from public.orders o join pos_receipts.sales s on s.order_id=o.id
      join public.organizations org on org.id=o.organization_id join public.branches b on b.id=o.branch_id where o.id=job.order_id;
    if recipient is null and job.kind <> 'sale_notification' then
      update pos_receipts.mail set request_id=0 where order_id=job.order_id and kind=job.kind;
      continue;
    end if;
    select net.http_post(url:=endpoint, headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||api_key,'apikey',api_key),
      body:=jsonb_build_object('type',job.kind,'email',recipient,'data',payload),timeout_milliseconds:=20000) into req;
    update pos_receipts.mail set request_id=req where order_id=job.order_id and kind=job.kind;
  end loop;
end $$;

-- Igual que antes; la confirmación al cliente solo se encola si su canal la tiene.
-- El correo se guarda igual: lo usa el aviso de pedido listo.
create or replace function public.finish_mobile_pos_sale(sale uuid,client_name text,phone text,email text)
returns void language plpgsql security definer set search_path = '' as $$
declare already_finished timestamptz; org uuid; channel text;
begin
  select s.finished_at, o.organization_id, pos_receipts.order_channel(o.delivery_type, o.order_type)
    into already_finished, org, channel from pos_receipts.sales s
    join public.orders o on o.id=s.order_id join public.staff st on st.organization_id=o.organization_id
    where s.order_id=sale and st.id=auth.uid() for update of s;
  if not found then raise exception 'Venta no disponible'; end if;
  if already_finished is not null then return; end if;
  email:=nullif(trim(email),'');
  if email is not null and (length(email)>254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Correo inválido'; end if;
  update public.orders set customer_name=coalesce(nullif(trim(client_name),''),customer_name),
    customer_phone=coalesce(nullif(trim(phone),''),customer_phone) where id=sale;
  update pos_receipts.sales set finished_at=now(),customer_email=email where order_id=sale;
  update pos_receipts.mail set due_at=now() where order_id=sale and request_id is null;
  if email is not null and pos_receipts.email_enabled(org, 'customer_receipt', channel) then
    insert into pos_receipts.mail values(sale,'order_confirmed',now(),null) on conflict do nothing;
  end if;
  perform pos_receipts.dispatch(sale);
end $$;
revoke all on function public.finish_mobile_pos_sale(uuid,text,text,text) from public,anon;
grant execute on function public.finish_mobile_pos_sale(uuid,text,text,text) to authenticated;

-- Pedido listo: ventas de la app con correo del cliente y canal con el aviso activo.
create or replace function pos_receipts.on_order_ready() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  if exists (select 1 from pos_receipts.sales s where s.order_id = new.id and s.customer_email is not null)
    and pos_receipts.email_enabled(new.organization_id, 'order_ready', pos_receipts.order_channel(new.delivery_type, new.order_type)) then
    insert into pos_receipts.mail values(new.id,'order_ready',now(),null) on conflict do nothing;
    perform pos_receipts.dispatch(new.id);
  end if;
  return new;
end $$;
drop trigger if exists mobile_pos_order_ready on public.orders;
create trigger mobile_pos_order_ready after update of status on public.orders for each row
when (new.status = 'ready' and old.status is distinct from 'ready')
execute function pos_receipts.on_order_ready();

commit;
