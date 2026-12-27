-- Campanita del panel: cada aviso queda también dentro de la cuenta, aunque no haya Telegram.

create table if not exists public.app_notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists app_notifications_user on public.app_notifications (user_id, created_at desc);
alter table public.app_notifications enable row level security;
drop policy if exists app_notifications_own on public.app_notifications;
create policy app_notifications_own on public.app_notifications for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.app_notifications from anon, authenticated;
grant select on public.app_notifications to authenticated;

create or replace function public.mark_notifications_read(p_ids bigint[] default null) returns void language sql security definer set search_path = '' as $$
  update public.app_notifications set read_at = now()
  where user_id = (select auth.uid()) and read_at is null and (p_ids is null or id = any (p_ids))
$$;
revoke all on function public.mark_notifications_read(bigint[]) from public, anon;
grant execute on function public.mark_notifications_read(bigint[]) to authenticated;

-- Todo aviso se guarda en la campanita; el envío a Telegram sigue dependiendo de las preferencias.
create or replace function private.notify_user(p_user uuid, p_kind text, p_body text) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.app_notifications (user_id, kind, body) values (p_user, p_kind, p_body);
  if exists (select 1 from public.notification_prefs where user_id = p_user and telegram_chat_id is not null and p_kind = any (types)) then
    insert into public.notifications (user_id, kind, body) values (p_user, p_kind, p_body);
  end if;
end $$;
revoke all on function private.notify_user(uuid, text, text) from public, anon, authenticated;

create or replace function public.engine_notifications_purge() returns void language sql security definer set search_path = '' as $$
  delete from public.notifications where created_at < now() - interval '7 days';
  delete from public.app_notifications where created_at < now() - interval '60 days';
$$;
revoke all on function public.engine_notifications_purge() from public, anon, authenticated;
grant execute on function public.engine_notifications_purge() to service_role;

-- El celular cargado en el alta también queda en el perfil.
update public.profiles p set phone = m.phone from public.merchants m
  where m.owner_id = p.id and coalesce(p.phone, '') = '' and coalesce(m.phone, '') <> '';
