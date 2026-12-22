-- API para tiendas online: órdenes creadas con clave secreta, límite por minuto y webhooks firmados con reintentos.
-- El envío de los webhooks lo hace el worker de la VPS (webhooks.py).

alter table public.orders
  add column if not exists return_url text check (return_url is null or return_url ~ '^https?://'),
  add column if not exists merchant_reference text not null default '';
-- Una referencia del comercio no puede tener dos órdenes abiertas a la vez.
create unique index if not exists orders_open_reference on public.orders (merchant_id, merchant_reference)
  where merchant_reference <> '' and status = 'pending';

create table if not exists public.api_hits (
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  minute timestamptz not null,
  n int not null default 0,
  primary key (merchant_id, minute)
);
alter table public.api_hits enable row level security;
revoke all on public.api_hits from anon, authenticated;

-- Valida la clave (por su hash), cuenta la solicitud del minuto y devuelve el comercio.
create or replace function public.engine_api_auth(p_hash bytea) returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.api_keys%rowtype; m public.merchants%rowtype; v_n int;
begin
  select * into k from public.api_keys where secret_hash = p_hash;
  if not found then return null; end if;
  update public.api_keys set last_used_at = now() where id = k.id;
  insert into public.api_hits (merchant_id, minute, n) values (k.merchant_id, date_trunc('minute', now()), 1)
    on conflict (merchant_id, minute) do update set n = public.api_hits.n + 1 returning n into v_n;
  delete from public.api_hits where merchant_id = k.merchant_id and minute < now() - interval '1 hour';
  select * into m from public.merchants where id = k.merchant_id;
  return jsonb_build_object('merchant_id', k.merchant_id, 'limited', v_n > 60, 'active', m.status = 'active' and m.account_status = 'active');
end $$;
revoke all on function public.engine_api_auth(bytea) from public, anon, authenticated;
grant execute on function public.engine_api_auth(bytea) to service_role;

-- Cuerpo común de la orden para webhooks.
create or replace function private.order_payload(o public.orders) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'order_id', 'ord_' || o.number, 'status', o.status, 'reference', nullif(o.merchant_reference, ''),
    'amount', o.amount, 'currency', o.currency,
    'payment', case when o.status in ('verified', 'review') then jsonb_build_object('method', o.method, 'bank_reference', nullif(o.reference, ''), 'verified_at', o.verified_at) end)
$$;

-- Webhooks: cola de envíos
alter table public.webhook_deliveries
  add column if not exists url text,
  add column if not exists next_attempt_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists last_error text;
alter table public.webhook_deliveries alter column attempts set default 0;
create index if not exists webhook_deliveries_due on public.webhook_deliveries (next_attempt_at) where delivered_at is null and next_attempt_at is not null;

create or replace function private.trg_order_webhook() returns trigger language plpgsql security definer set search_path = '' as $$
declare w public.webhook_endpoints%rowtype; ev text[]; e text;
begin
  if tg_op = 'INSERT' then ev := array['order.created'];
  elsif new.status is distinct from old.status then
    ev := case new.status
      when 'verified' then array['order.paid', 'order.verified'] when 'review' then array['order.paid', 'order.review']
      when 'rejected' then array['order.rejected'] when 'expired' then array['order.expired'] else array[]::text[] end;
  else return new; end if;
  select * into w from public.webhook_endpoints where merchant_id = new.merchant_id and active;
  if not found then return new; end if;
  foreach e in array ev loop
    if e = any (w.events) then
      -- Unos segundos de espera: la función del checkout completa la referencia justo después de verificar.
      insert into public.webhook_deliveries (merchant_id, order_id, event, url, next_attempt_at) values (new.merchant_id, new.id, e, w.url, now() + interval '3 seconds');
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists orders_webhook on public.orders;
create trigger orders_webhook after insert or update of status on public.orders for each row execute function private.trg_order_webhook();

-- El worker pide los envíos vencidos (se reservan 2 minutos para no duplicarlos) y reporta el resultado.
create or replace function public.engine_webhooks_pending(p_limit int default 20)
returns table (id uuid, url text, secret text, body text, attempts int) language sql security definer set search_path = '' as $$
  with due as (
    select d.id from public.webhook_deliveries d
    where d.delivered_at is null and d.next_attempt_at is not null and d.next_attempt_at <= now()
    order by d.next_attempt_at limit greatest(1, least(p_limit, 50)) for update skip locked
  ), leased as (
    update public.webhook_deliveries d set next_attempt_at = now() + interval '2 minutes' from due where d.id = due.id returning d.*
  )
  select l.id, w.url, w.secret,
    jsonb_build_object('id', 'evt_' || replace(l.id::text, '-', ''), 'type', l.event, 'created_at', l.created_at, 'data', private.order_payload(o))::text,
    l.attempts
  from leased l
  join public.webhook_endpoints w on w.merchant_id = l.merchant_id and w.active
  join public.orders o on o.id = l.order_id
$$;

create or replace function public.engine_webhook_done(p_id uuid, p_status int, p_ms int, p_error text default null) returns void language sql security definer set search_path = '' as $$
  update public.webhook_deliveries set
    attempts = attempts + 1, status_code = p_status, duration_ms = p_ms, last_error = left(p_error, 200),
    delivered_at = case when p_status between 200 and 299 then now() end,
    next_attempt_at = case
      when p_status between 200 and 299 then null
      when attempts + 1 >= 4 then null
      else now() + (array[interval '1 minute', interval '5 minutes', interval '30 minutes'])[attempts + 1] end
  where id = p_id
$$;
revoke all on function public.engine_webhooks_pending(int), public.engine_webhook_done(uuid, int, int, text) from public, anon, authenticated;
grant execute on function public.engine_webhooks_pending(int), public.engine_webhook_done(uuid, int, int, text) to service_role;

-- Entregas viejas fuera de la cola
create or replace function public.engine_notifications_purge() returns void language sql security definer set search_path = '' as $$
  delete from public.notifications where created_at < now() - interval '7 days';
  delete from public.app_notifications where created_at < now() - interval '60 days';
  delete from public.webhook_deliveries where created_at < now() - interval '30 days';
$$;
revoke all on function public.engine_notifications_purge() from public, anon, authenticated;
grant execute on function public.engine_notifications_purge() to service_role;
