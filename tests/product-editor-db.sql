-- Integration test: synthetic product only; all writes roll back.
begin;
set local role authenticated;
do $$
declare
  staff_id uuid;
  org_id uuid;
  fixture_product_id uuid := gen_random_uuid();
  group_id uuid := gen_random_uuid();
  option_id uuid := gen_random_uuid();
  fixture_category_id uuid := gen_random_uuid();
  fixture_image_id uuid := gen_random_uuid();
  version timestamptz;
  saved jsonb;
  body jsonb;
  rejected boolean := false;
begin
  select id,organization_id into staff_id,org_id from public.staff where organization_id is not null limit 1;
  if staff_id is null then raise exception 'No staff fixture is available'; end if;
  perform set_config('request.jwt.claim.sub',staff_id::text,true);
  insert into public.products(id,organization_id,name,base_price,is_active,status)
    values(fixture_product_id,org_id,'__mobile_editor_rollback_test__',1000,true,'available');
  insert into public.categories(id,organization_id,name) values(fixture_category_id,org_id,'__mobile_editor_test_category__');
  select updated_at into version from public.products where id=fixture_product_id;
  body := jsonb_build_object('name','__updated_editor_test__','price',12900,'description','Test description','status','unavailable',
    'category_ids',jsonb_build_array(fixture_category_id),'images',jsonb_build_array(jsonb_build_object('id',fixture_image_id,'url','https://example.com/editor-test.jpg')),'video_url','https://example.com/editor-test.mp4',
    'groups',jsonb_build_array(jsonb_build_object('id',group_id,'name','Tamaño','required',true,'sort',0,
      'options',jsonb_build_array(jsonb_build_object('id',option_id,'name','Grande','modifier',4000,'sort',0)))));
  saved := public.save_mobile_product(fixture_product_id,version,body);
  if saved->>'id' <> fixture_product_id::text then raise exception 'Save did not return the expected product'; end if;
  if not exists(select 1 from public.products p where p.id=fixture_product_id and p.name='__updated_editor_test__' and p.base_price=12900 and p.status='unavailable') then raise exception 'Product fields did not persist'; end if;
  if not exists(select 1 from public.product_images i where i.id=fixture_image_id and i.product_id=fixture_product_id and i.is_primary=true) then raise exception 'Image did not persist'; end if;
  if not exists(select 1 from public.product_categories c where c.product_id=fixture_product_id and c.category_id=fixture_category_id) then raise exception 'Category did not persist'; end if;
  if not exists(select 1 from public.variant_options o where o.id=option_id and o.variant_group_id=group_id and o.price_modifier=4000 and o.is_active=true) then raise exception 'Variant did not persist'; end if;
  begin
    perform public.save_mobile_product(fixture_product_id,(saved->>'updated_at')::timestamptz - interval '1 second',body || '{"name":"must_not_persist"}'::jsonb);
  exception when serialization_failure then rejected := true;
  end;
  if not rejected then raise exception 'Concurrent edit was not rejected'; end if;
  select updated_at into version from public.products where id=fixture_product_id;
  rejected := false;
  begin
    perform public.save_mobile_product(fixture_product_id,version,body || jsonb_build_object('category_ids',jsonb_build_array(gen_random_uuid())));
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Invalid category was not rejected'; end if;
  if exists(select 1 from public.products p where p.id=fixture_product_id and p.name='must_not_persist') then raise exception 'Rejected edit changed the product'; end if;
end;
$$;
rollback;
select 'Atomic save, variant persistence, concurrency and category ownership checks passed; all fixture changes rolled back.' as result;
