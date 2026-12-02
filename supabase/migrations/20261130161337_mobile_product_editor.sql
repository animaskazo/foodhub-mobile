-- Atomic, tenant-scoped editing. Uses caller privileges and existing RLS.
create or replace function public.save_mobile_product(p_product_id uuid, p_expected_updated_at timestamptz, p_data jsonb)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_org uuid;
  v_product public.products%rowtype;
  v_group jsonb;
  v_option jsonb;
  v_image jsonb;
  v_id uuid;
  v_group_id uuid;
  v_price numeric;
  v_updated timestamptz;
  v_sort integer := 0;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión para editar productos.' using errcode = '42501'; end if;
  select organization_id into v_org from public.staff where id = auth.uid();
  if v_org is null then raise exception 'No tienes una tienda asignada.' using errcode = '42501'; end if;
  select * into v_product from public.products where id = p_product_id and organization_id = v_org and is_active is true for update;
  if not found then raise exception 'No tienes acceso a este producto.' using errcode = '42501'; end if;
  if v_product.updated_at is distinct from p_expected_updated_at then
    raise exception 'El producto cambió desde que lo abriste. Vuelve al listado y ábrelo nuevamente.' using errcode = '40001';
  end if;
  v_price := (p_data->>'price')::numeric;
  if nullif(btrim(p_data->>'name'),'') is null or length(p_data->>'name') > 120 or v_price is null or v_price < 0 or v_price > 1000000000 or v_price <> trunc(v_price)
     or (p_data->>'status') is null or (p_data->>'status') not in ('available','unavailable') then raise exception 'Revisa el nombre, precio y estado del producto.'; end if;
  if jsonb_typeof(p_data->'category_ids') is distinct from 'array' or jsonb_typeof(p_data->'images') is distinct from 'array' then raise exception 'Datos del producto incompletos.'; end if;
  if exists (select 1 from jsonb_array_elements_text(p_data->'category_ids') c where not exists (select 1 from public.categories where id = c::uuid and organization_id = v_org)) then
    raise exception 'Hay una categoría que no pertenece a tu tienda.' using errcode = '42501';
  end if;

  if jsonb_typeof(p_data->'groups') = 'array' then
    -- Disable replaced copies rather than deleting IDs referenced by old orders.
    update public.variant_options set is_active = false where variant_group_id in (select id from public.variant_groups where product_id = p_product_id);
    update public.variant_groups set is_required = false where product_id = p_product_id;
    for v_group in select value from jsonb_array_elements(p_data->'groups') loop
      v_group_id := (v_group->>'id')::uuid;
      if nullif(btrim(v_group->>'name'),'') is null or jsonb_typeof(v_group->'options') is distinct from 'array' or jsonb_array_length(v_group->'options') = 0 then raise exception 'Completa los grupos de variantes.'; end if;
      insert into public.variant_groups (id,product_id,name,is_required,sort_order) values
        (v_group_id,p_product_id,btrim(v_group->>'name'),coalesce((v_group->>'required')::boolean,false),(v_group->>'sort')::integer)
      on conflict (id) do update set name=excluded.name,is_required=excluded.is_required,sort_order=excluded.sort_order
        where variant_groups.product_id = p_product_id;
      if not found then raise exception 'Una variante no pertenece a este producto.' using errcode='42501'; end if;
      for v_option in select value from jsonb_array_elements(v_group->'options') loop
        if nullif(btrim(v_option->>'name'),'') is null or (v_option->>'modifier') is null or v_price+(v_option->>'modifier')::numeric < 0
          or v_price+(v_option->>'modifier')::numeric > 1000000000 then raise exception 'Revisa el nombre y precio de las variantes.'; end if;
        insert into public.variant_options (id,variant_group_id,name,price_modifier,sort_order,is_active) values
          ((v_option->>'id')::uuid,v_group_id,btrim(v_option->>'name'),(v_option->>'modifier')::numeric,(v_option->>'sort')::integer,true)
        on conflict (id) do update set name=excluded.name,price_modifier=excluded.price_modifier,sort_order=excluded.sort_order,is_active=true
          where variant_options.variant_group_id = v_group_id;
        if not found then raise exception 'Una opción no pertenece a este grupo.' using errcode='42501'; end if;
      end loop;
    end loop;
  end if;

  delete from public.product_categories where product_id=p_product_id;
  insert into public.product_categories (product_id,category_id)
    select p_product_id,c::uuid from jsonb_array_elements_text(p_data->'category_ids') c;
  for v_image in select value from jsonb_array_elements(p_data->'images') loop
    if (v_image->>'url') !~ '^https?://' then raise exception 'La imagen debe tener una dirección válida.'; end if;
    v_id := (v_image->>'id')::uuid;
    insert into public.product_images (id,product_id,url,is_primary,sort_order) values
      (v_id,p_product_id,v_image->>'url',v_sort=0,v_sort)
    on conflict(id) do update set url=excluded.url,is_primary=excluded.is_primary,sort_order=excluded.sort_order
      where product_images.product_id=p_product_id;
    if not found then raise exception 'La imagen no pertenece a este producto.' using errcode='42501'; end if;
    v_sort := v_sort + 1;
  end loop;
  delete from public.product_images where product_id=p_product_id and id not in (select (value->>'id')::uuid from jsonb_array_elements(p_data->'images'));
  if nullif(p_data->>'video_url','') is not null and (p_data->>'video_url') !~ '^https?://' then raise exception 'El video debe tener una dirección válida.'; end if;
  update public.products set name=btrim(p_data->>'name'),base_price=v_price,description=nullif(btrim(p_data->>'description'),''),
    status=(p_data->>'status')::public.product_status,video_url=nullif(p_data->>'video_url',''),updated_at=clock_timestamp()
    where id=p_product_id and organization_id=v_org returning updated_at into v_updated;
  return jsonb_build_object('id',p_product_id,'updated_at',v_updated);
end;
$$;
revoke all on function public.save_mobile_product(uuid,timestamptz,jsonb) from public, anon;
grant execute on function public.save_mobile_product(uuid,timestamptz,jsonb) to authenticated;
