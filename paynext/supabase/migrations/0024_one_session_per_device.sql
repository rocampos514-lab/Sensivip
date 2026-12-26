-- Una sola sesión por dispositivo y navegador: al ingresar de nuevo, la anterior se cierra.

alter table public.session_info add column if not exists device_id text not null default '';

drop function if exists public.touch_session(text, text);

create or replace function public.touch_session(p_city text default '', p_country text default '', p_device text default '')
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_device text := left(coalesce(p_device, ''), 64);
  v_created timestamptz;
begin
  if v_user is null or v_sid is null then return false; end if;
  select created_at into v_created from auth.sessions where id = v_sid and user_id = v_user;
  if not found then return false; end if;

  insert into public.session_info as s (session_id, user_id, city, country, device_id)
  values (v_sid, v_user, left(coalesce(p_city, ''), 80), left(coalesce(p_country, ''), 60), v_device)
  on conflict (session_id) do update set
    city = case when excluded.country = '' then s.city else excluded.city end,
    country = case when excluded.country = '' then s.country else excluded.country end,
    device_id = case when excluded.device_id = '' then s.device_id else excluded.device_id end,
    seen_at = now();

  -- Solo se cierran las anteriores a esta, del mismo usuario y del mismo dispositivo.
  if v_device <> '' then
    delete from auth.sessions a using public.session_info i
     where i.session_id = a.id and i.device_id = v_device
       and a.user_id = v_user and a.id <> v_sid and a.created_at < v_created;
  end if;

  delete from public.session_info i where i.user_id = v_user
    and not exists (select 1 from auth.sessions a where a.id = i.session_id);
  return true;
end $$;

revoke all on function public.touch_session(text, text, text) from public, anon;
grant execute on function public.touch_session(text, text, text) to authenticated;
