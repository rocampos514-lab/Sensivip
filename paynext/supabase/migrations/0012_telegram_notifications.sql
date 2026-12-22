-- Avisos por Telegram: preferencias por usuario, cola de envío y disparadores.
-- El envío lo hace el worker de la VPS (el token del bot vive solo en /etc/paynext/worker.env).

create table public.notification_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  telegram_chat_id text check (telegram_chat_id ~ '^-?[0-9]{5,15}$'),
  types text[] not null default '{}',
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
create policy notification_prefs_own on public.notification_prefs for select to authenticated using (user_id = (select auth.uid()));
grant select on public.notification_prefs to authenticated;

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  body text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  attempts int not null default 0,
  last_error text
);
create index on public.notifications (created_at) where sent_at is null;
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;

-- Tipos de aviso. Los de administrador solo los puede activar quien es administrador.
create or replace function private.notification_types(p_admin boolean) returns text[] language sql immutable set search_path = '' as $$
  select case when p_admin
    then array['payment_verified', 'payment_review', 'account_approved', 'admin_new_merchant', 'admin_activation_request']
    else array['payment_verified', 'payment_review', 'account_approved'] end
$$;

create or replace function private.fmt_pyg(n numeric) returns text language sql immutable set search_path = '' as $$
  select 'Gs. ' || replace(to_char(round(n), 'FM999G999G999G999'), ',', '.')
$$;

-- Encola un aviso si el usuario cargó su chat y tiene ese tipo activado.
create or replace function private.notify_user(p_user uuid, p_kind text, p_body text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.notification_prefs where user_id = p_user and telegram_chat_id is not null and p_kind = any (types)) then
    insert into public.notifications (user_id, kind, body) values (p_user, p_kind, p_body);
  end if;
end $$;
revoke all on function private.notify_user(uuid, text, text) from public, anon, authenticated;

create or replace function private.notify_admins(p_kind text, p_body text) returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select pr.id from public.profiles pr where pr.is_admin loop
    perform private.notify_user(r.id, p_kind, p_body);
  end loop;
end $$;
revoke all on function private.notify_admins(text, text) from public, anon, authenticated;

-- El usuario guarda su chat y qué avisos quiere. Si cambia el chat, se envía un mensaje de confirmación.
create or replace function public.save_notification_prefs(p_chat_id text, p_types text[]) returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); v_admin boolean := private.is_admin(); old public.notification_prefs%rowtype; v_chat text := nullif(btrim(coalesce(p_chat_id, '')), ''); v_types text[];
begin
  if uid is null then raise exception 'Sin sesión'; end if;
  if v_chat is not null and v_chat !~ '^-?[0-9]{5,15}$' then raise exception 'El chat ID son solo números'; end if;
  select coalesce(array_agg(t), '{}') into v_types from unnest(coalesce(p_types, '{}')) t where t = any (private.notification_types(v_admin));
  select * into old from public.notification_prefs where user_id = uid;
  insert into public.notification_prefs (user_id, telegram_chat_id, types, verified_at, updated_at)
  values (uid, v_chat, v_types, null, now())
  on conflict (user_id) do update set
    telegram_chat_id = excluded.telegram_chat_id, types = excluded.types, updated_at = now(),
    verified_at = case when excluded.telegram_chat_id is not distinct from public.notification_prefs.telegram_chat_id then public.notification_prefs.verified_at else null end;
  if v_chat is not null and old.telegram_chat_id is distinct from v_chat then
    insert into public.notifications (user_id, kind, body) values (uid, 'test', 'Paynext conectado. Desde ahora recibís acá los avisos que elegiste.');
  end if;
end $$;
revoke all on function public.save_notification_prefs(text, text[]) from public, anon;
grant execute on function public.save_notification_prefs(text, text[]) to authenticated;

-- Reenvía el mensaje de prueba.
create or replace function public.send_notification_test() returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.notification_prefs where user_id = uid and telegram_chat_id is not null) then raise exception 'Cargá primero tu chat ID'; end if;
  if exists (select 1 from public.notifications where user_id = uid and kind = 'test' and created_at > now() - interval '30 seconds') then return; end if;
  insert into public.notifications (user_id, kind, body) values (uid, 'test', 'Paynext conectado. Desde ahora recibís acá los avisos que elegiste.');
end $$;
revoke all on function public.send_notification_test() from public, anon;
grant execute on function public.send_notification_test() to authenticated;

-- Para el worker (solo service_role).
create or replace function public.engine_notifications_pending(p_limit int default 20)
returns table (id bigint, chat_id text, body text) language sql security definer set search_path = '' as $$
  select n.id, p.telegram_chat_id, n.body
  from public.notifications n join public.notification_prefs p on p.user_id = n.user_id
  where n.sent_at is null and n.attempts < 5 and p.telegram_chat_id is not null and n.created_at > now() - interval '1 day'
  order by n.id limit greatest(1, least(p_limit, 50))
$$;

create or replace function public.engine_notification_done(p_id bigint, p_ok boolean, p_error text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_kind text;
begin
  update public.notifications set attempts = attempts + 1, sent_at = case when p_ok then now() else null end, last_error = case when p_ok then null else left(coalesce(p_error, 'error'), 200) end
    where id = p_id returning user_id, kind into v_user, v_kind;
  if p_ok and v_kind = 'test' then update public.notification_prefs set verified_at = now() where user_id = v_user; end if;
end $$;

create or replace function public.engine_notifications_purge() returns void language sql security definer set search_path = '' as $$
  delete from public.notifications where created_at < now() - interval '7 days'
$$;
revoke all on function public.engine_notifications_pending(int), public.engine_notification_done(bigint, boolean, text), public.engine_notifications_purge() from public, anon, authenticated;
grant execute on function public.engine_notifications_pending(int), public.engine_notification_done(bigint, boolean, text), public.engine_notifications_purge() to service_role;

-- Disparadores
create or replace function private.trg_order_notify() returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype; line text;
begin
  if new.status is not distinct from old.status or new.status not in ('verified', 'review') then return new; end if;
  select * into m from public.merchants where id = new.merchant_id;
  line := 'ORD-' || new.number || ' · ' || private.fmt_pyg(new.amount) || case when coalesce(new.customer_email, '') <> '' then ' · ' || new.customer_email else '' end;
  if new.status = 'verified' then
    perform private.notify_user(m.owner_id, 'payment_verified', 'Pago verificado' || E'\n' || line);
  else
    perform private.notify_user(m.owner_id, 'payment_review', 'Pago en revisión: ' || coalesce(new.review_reason, 'no coincide del todo') || E'\n' || line);
  end if;
  return new;
end $$;
create trigger orders_notify after update of status on public.orders for each row execute function private.trg_order_notify();

create or replace function private.trg_merchant_notify() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify_admins('admin_new_merchant', 'Nuevo registro en Paynext: ' || coalesce(nullif(new.trade_name, ''), 'comercio sin nombre'));
  elsif new.account_status is distinct from old.account_status then
    if new.account_status = 'pending_review' then
      perform private.notify_admins('admin_activation_request', 'Solicitud de activación: ' || coalesce(nullif(new.trade_name, ''), 'comercio sin nombre') || E'\nCredenciales cargadas y plan elegido. Falta validar el pago del plan.');
    elsif new.account_status = 'active' then
      perform private.notify_user(new.owner_id, 'account_approved', 'Tu cuenta de Paynext ya está activa. Podés empezar a cobrar.');
    end if;
  end if;
  return new;
end $$;
create trigger merchants_notify after insert or update of account_status on public.merchants for each row execute function private.trg_merchant_notify();
