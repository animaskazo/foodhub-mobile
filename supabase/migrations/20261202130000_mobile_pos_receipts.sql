begin;
create schema if not exists pos_receipts;
revoke all on schema pos_receipts from public, anon, authenticated;
create table pos_receipts.sales (
  order_id uuid primary key references public.orders on delete cascade,
  finished_at timestamptz,
  customer_email text
);
create table pos_receipts.mail (
  order_id uuid references pos_receipts.sales on delete cascade,
  kind text check (kind in ('sale_notification','order_confirmed')),
  due_at timestamptz not null,
  request_id bigint,
  primary key (order_id, kind)
);

create function pos_receipts.on_payment() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  insert into pos_receipts.sales(order_id) values(new.order_id) on conflict do nothing;
  insert into pos_receipts.mail values(new.order_id,'sale_notification',now()+interval '5 minutes',null)
    on conflict do nothing;
  return new;
end $$;
create trigger mobile_pos_receipt after insert on public.payments for each row
when (new.status = 'paid' and new.payment_details->>'source' = 'mobile_pos_v2')
execute function pos_receipts.on_payment();

create function pos_receipts.dispatch(due_order uuid default null) returns void language plpgsql security definer
set search_path = '' as $$
declare job record; payload jsonb; recipient text; req bigint; endpoint text; api_key text;
begin
  select decrypted_secret into endpoint from vault.decrypted_secrets where name='foodhub_pos_mail_url';
  select decrypted_secret into api_key from vault.decrypted_secrets where name='foodhub_pos_mail_public_key';
  if endpoint is null or api_key is null then return; end if;
  for job in select * from pos_receipts.mail where request_id is null and due_at <= now()
    and (due_order is null or order_id=due_order) order by due_at limit 50 for update skip locked
  loop
    select jsonb_build_object('order_id',o.id,'order_number',o.order_number,'total',o.total,'subtotal',o.subtotal,
      'discount_amount',o.discount_amount,'delivery_fee',o.delivery_fee,'delivery_type',o.delivery_type,
      'channel','POS','customer_name',o.customer_name,'customer_phone',o.customer_phone,
      'payment_method',(select p.method from public.payments p where p.order_id=o.id and p.status='paid' limit 1),
      'organization',jsonb_build_object('id',org.id,'name',org.name,'email',to_jsonb(org)->>'email','logo_url',to_jsonb(org)->>'logo_url'),
      'branch',jsonb_build_object('name',b.name,'address',to_jsonb(b)->>'address'),
      'items',(select jsonb_agg(jsonb_build_object('product_name',i.product_name,'quantity',i.quantity,'total_price',i.total_price)) from public.order_items i where i.order_id=o.id)),
      case when job.kind='order_confirmed' then s.customer_email else to_jsonb(org)->>'email' end
    into payload,recipient from public.orders o join pos_receipts.sales s on s.order_id=o.id
      join public.organizations org on org.id=o.organization_id join public.branches b on b.id=o.branch_id where o.id=job.order_id;
    select net.http_post(url:=endpoint, headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||api_key,'apikey',api_key),
      body:=jsonb_build_object('type',job.kind,'email',recipient,'data',payload),timeout_milliseconds:=20000) into req;
    update pos_receipts.mail set request_id=req where order_id=job.order_id and kind=job.kind;
  end loop;
end $$;

create function public.finish_mobile_pos_sale(sale uuid,client_name text,phone text,email text)
returns void language plpgsql security definer set search_path = '' as $$
declare already_finished timestamptz;
begin
  select s.finished_at into already_finished from pos_receipts.sales s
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
  if email is not null then insert into pos_receipts.mail values(sale,'order_confirmed',now(),null) on conflict do nothing; end if;
  perform pos_receipts.dispatch(sale);
end $$;
revoke all on function public.finish_mobile_pos_sale(uuid,text,text,text) from public,anon;
grant execute on function public.finish_mobile_pos_sale(uuid,text,text,text) to authenticated;
select cron.schedule('foodhub-mobile-pos-mail','* * * * *','select pos_receipts.dispatch()');
commit;
