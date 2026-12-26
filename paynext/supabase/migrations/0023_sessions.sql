-- Sesiones activas en «Mi cuenta»: listado, cierre individual y ubicación aproximada.

create table if not exists public.session_info (
  session_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  city text not null default '',
  country text not null default '',
  seen_at timestamptz not null default now()
);
alter table public.session_info enable row level security;
create index if not exists session_info_user on public.session_info (user_id);

-- Verdadero si la sesión del token sigue abierta.
create or replace function private.session_alive()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'session_id', '') = ''
      or exists (select 1 from auth.sessions where id = ((select auth.jwt()) ->> 'session_id')::uuid)
$$;

-- Una sesión cerrada desde otro equipo pierde el acceso a los datos sin esperar a que venza el token.
create or replace function private.owns_merchant(m uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.session_alive()
     and exists (select 1 from public.merchants where id = m and owner_id = (select auth.uid()))
$$;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.session_alive()
     and coalesce((select is_admin from public.profiles where id = (select auth.uid())), false)
$$;

-- Registra actividad de la sesión actual. Devuelve falso si fue cerrada.
create or replace function public.touch_session(p_city text default '', p_country text default '')
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if v_user is null or v_sid is null then return false; end if;
  if not exists (select 1 from auth.sessions where id = v_sid and user_id = v_user) then return false; end if;
  insert into public.session_info as s (session_id, user_id, city, country)
  values (v_sid, v_user, left(coalesce(p_city, ''), 80), left(coalesce(p_country, ''), 60))
  on conflict (session_id) do update set
    city = case when excluded.country = '' then s.city else excluded.city end,
    country = case when excluded.country = '' then s.country else excluded.country end,
    seen_at = now();
  delete from public.session_info i where i.user_id = v_user
    and not exists (select 1 from auth.sessions a where a.id = i.session_id);
  return true;
end $$;

create or replace function public.my_sessions()
returns table (id uuid, created_at timestamptz, seen_at timestamptz, user_agent text, ip text, city text, country text, is_current boolean)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.created_at,
         greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'UTC', i.seen_at),
         coalesce(s.user_agent, ''), coalesce(host(s.ip), ''), coalesce(i.city, ''), coalesce(i.country, ''),
         s.id::text = coalesce(auth.jwt() ->> 'session_id', '')
    from auth.sessions s
    left join public.session_info i on i.session_id = s.id
   where s.user_id = auth.uid() and private.session_alive()
     and (s.not_after is null or s.not_after > now())
   order by 8 desc, 3 desc
$$;

-- Cierra una sesión propia distinta de la actual (la actual se cierra desde el cliente).
create or replace function public.revoke_session(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not private.session_alive() then raise exception 'not_authenticated'; end if;
  if p_id::text = coalesce(auth.jwt() ->> 'session_id', '') then raise exception 'current_session'; end if;
  delete from auth.sessions where id = p_id and user_id = auth.uid();
  delete from public.session_info where session_id = p_id and user_id = auth.uid();
end $$;

revoke all on function private.session_alive() from public;
grant execute on function private.session_alive() to authenticated;
revoke all on function public.touch_session(text, text) from public, anon;
revoke all on function public.my_sessions() from public, anon;
revoke all on function public.revoke_session(uuid) from public, anon;
grant execute on function public.touch_session(text, text) to authenticated;
grant execute on function public.my_sessions() to authenticated;
grant execute on function public.revoke_session(uuid) to authenticated;
