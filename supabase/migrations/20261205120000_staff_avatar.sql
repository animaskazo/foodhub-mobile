-- Foto de perfil del usuario (staff.avatar_url ya existe desde el esquema inicial).
-- Cada usuario cambia solo SU foto y solo esa columna: la app no actualiza
-- la tabla staff directamente, así no depende de las policies de staff.
begin;

create or replace function public.set_my_avatar(p_url text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_url text := nullif(trim(p_url), '');
begin
  if auth.uid() is null then raise exception 'Sin sesión'; end if;
  -- Solo imágenes del bucket público "images" de este proyecto (o null para quitarla).
  if v_url is not null and v_url !~ '^https://[^/]+/storage/v1/object/public/images/avatars/' then
    raise exception 'URL de imagen inválida';
  end if;
  update public.staff set avatar_url = v_url where id = auth.uid();
  if not found then raise exception 'Usuario sin local asignado'; end if;
  return v_url;
end $$;

revoke all on function public.set_my_avatar(text) from public, anon;
grant execute on function public.set_my_avatar(text) to authenticated;

commit;
