-- Preferencias de correo del negocio para las ventas del POS móvil.
-- Se guardan en organizations.settings -> 'emails':
--   sale_notification     boolean  aviso de cada venta al negocio (por defecto true)
--   sale_notification_to  text     destino del aviso; vacío = correo del dueño
--   customer_receipt      boolean  confirmación de pedido al cliente (por defecto true)
--   order_ready           boolean  aviso al cliente cuando el pedido está listo (por defecto true)
-- Aplican solo a ventas cobradas desde la app (pos_receipts). La tienda online
-- y el POS web no cambian.
begin;

-- Lee un interruptor; si no está configurado, vale el valor por defecto.
create or replace function pos_receipts.email_enabled(org uuid, pref text, fallback boolean default true)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (o.settings -> 'emails' ->> pref)::boolean from public.organizations o where o.id = org), fallback)
$$;

-- Guarda las preferencias sin tocar el resto de settings (turnos, zonas, etc.).
create or replace function public.set_email_settings(prefs jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare org uuid; clean jsonb; destination text; current_prefs jsonb;
begin
  select st.organization_id into org from public.staff st
    where st.id = auth.uid() and st.role in ('owner', 'manager', 'admin') limit 1;
  if org is null then raise exception 'Sin permiso para cambiar la configuración'; end if;
  if jsonb_typeof(prefs) is distinct from 'object' then raise exception 'Configuración inválida'; end if;

  -- Lo que no viene en prefs conserva su valor actual.
  select coalesce(o.settings -> 'emails', '{}'::jsonb) into current_prefs
    from public.organizations o where o.id = org for update;
  prefs := current_prefs || prefs;

  destination := nullif(trim(prefs ->> 'sale_notification_to'), '');
  if destination is not null and (length(destination) > 254
    or destination !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'Correo inválido';
  end if;

  clean := jsonb_build_object(
    'sale_notification', coalesce((prefs ->> 'sale_notification')::boolean, true),
    'sale_notification_to', destination,
    'customer_receipt', coalesce((prefs ->> 'customer_receipt')::boolean, true),
    'order_ready', coalesce((prefs ->> 'order_ready')::boolean, true));

  update public.organizations
    set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('emails', clean)
    where id = org;
  return clean;
end $$;
revoke all on function public.set_email_settings(jsonb) from public, anon;
grant execute on function public.set_email_settings(jsonb) to authenticated;
revoke all on function pos_receipts.email_enabled(uuid, text, boolean) from public, anon, authenticated;

alter table pos_receipts.mail drop constraint if exists mail_kind_check;
alter table pos_receipts.mail add constraint mail_kind_check
  check (kind in ('sale_notification', 'order_confirmed', 'order_ready'));

-- La venta se registra siempre (la necesita "Venta confirmada"); el aviso, solo si está activo.
create or replace function pos_receipts.on_payment() returns trigger language plpgsql security definer
set search_path = '' as $$
declare org uuid;
begin
  insert into pos_receipts.sales(order_id) values(new.order_id) on conflict do nothing;
  select o.organization_id into org from public.orders o where o.id = new.order_id;
  if pos_receipts.email_enabled(org, 'sale_notification') then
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
declare job record; payload jsonb; recipient text; destination text; org_id uuid; req bigint; endpoint text; api_key text;
  pref text;
begin
  select decrypted_secret into endpoint from vault.decrypted_secrets where name='foodhub_pos_mail_url';
  select decrypted_secret into api_key from vault.decrypted_secrets where name='foodhub_pos_mail_public_key';
  if endpoint is null or api_key is null then return; end if;
  for job in select * from pos_receipts.mail where request_id is null and due_at <= now()
    and (due_order is null or order_id=due_order) order by due_at limit 50 for update skip locked
  loop
    select o.organization_id, nullif(trim(org.settings -> 'emails' ->> 'sale_notification_to'), '')
      into org_id, destination
      from public.orders o join public.organizations org on org.id=o.organization_id where o.id=job.order_id;
    pref := case job.kind when 'sale_notification' then 'sale_notification'
      when 'order_confirmed' then 'customer_receipt' else 'order_ready' end;
    if not pos_receipts.email_enabled(org_id, pref) then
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

-- Igual que antes; la confirmación al cliente solo se encola si está activa.
-- El correo se guarda igual: lo usa el aviso de pedido listo.
create or replace function public.finish_mobile_pos_sale(sale uuid,client_name text,phone text,email text)
returns void language plpgsql security definer set search_path = '' as $$
declare already_finished timestamptz; org uuid;
begin
  select s.finished_at, o.organization_id into already_finished, org from pos_receipts.sales s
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
  if email is not null and pos_receipts.email_enabled(org, 'customer_receipt') then
    insert into pos_receipts.mail values(sale,'order_confirmed',now(),null) on conflict do nothing;
  end if;
  perform pos_receipts.dispatch(sale);
end $$;
revoke all on function public.finish_mobile_pos_sale(uuid,text,text,text) from public,anon;
grant execute on function public.finish_mobile_pos_sale(uuid,text,text,text) to authenticated;

-- Pedido listo: solo ventas de la app con correo del cliente y la opción activa.
create or replace function pos_receipts.on_order_ready() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  if exists (select 1 from pos_receipts.sales s where s.order_id = new.id and s.customer_email is not null)
    and pos_receipts.email_enabled(new.organization_id, 'order_ready') then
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
