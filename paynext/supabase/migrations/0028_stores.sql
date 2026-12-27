-- Varios comercios por cuenta. La cuenta (merchants) sigue siendo la que paga el plan, conecta Solar, Gmail y Binance,
-- y acumula el cupo y el espacio. El primer comercio es la propia cuenta (store_id nulo); los demás van en stores.
-- Se puede ejecutar más de una vez.

alter table public.plans add column if not exists max_stores int not null default 1 check (max_stores between 1 and 100);
update public.plans set max_stores = case name when 'Personal' then 2 when 'Empresarial' then 3 end
  where name in ('Personal', 'Empresarial') and max_stores = 1;

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 60),
  website text not null default '',
  logo_path text,
  active boolean not null default true,
  webhook_url text check (webhook_url is null or webhook_url ~ '^https://'),
  webhook_secret text not null default ('pn_whk_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
  webhook_events text[] not null default array['order.verified','order.rejected','order.expired'],
  webhook_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists stores_merchant on public.stores (merchant_id);

alter table public.products add column if not exists store_id uuid references public.stores(id);
alter table public.payment_links add column if not exists store_id uuid references public.stores(id);
alter table public.orders add column if not exists store_id uuid references public.stores(id);
alter table public.api_keys add column if not exists store_id uuid references public.stores(id) on delete cascade;
create index if not exists orders_store on public.orders (store_id) where store_id is not null;

alter table public.stores enable row level security;
drop policy if exists stores_owner on public.stores;
create policy stores_owner on public.stores for all to authenticated using (private.owns_merchant(merchant_id)) with check (private.owns_merchant(merchant_id));
drop policy if exists stores_admin on public.stores;
create policy stores_admin on public.stores for select to authenticated using (private.is_admin());
revoke all on public.stores from anon, authenticated;
grant select, delete on public.stores to authenticated;
grant insert (merchant_id, name, website, logo_path) on public.stores to authenticated;
grant update (name, website, logo_path, active, webhook_url, webhook_events, webhook_active) on public.stores to authenticated;
grant all on public.stores to service_role;

-- Comercios que permite la cuenta, contando el primero.
create or replace function private.store_limit(p_merchant uuid) returns int language sql stable security definer set search_path = '' as $$
  select case when private.is_exempt(m) then 100
    else coalesce((select p.max_stores from public.plans p where p.id = m.plan_id), 1) end
  from public.merchants m where m.id = p_merchant
$$;

-- Si el plan baja, los comercios que sobran (los más nuevos) dejan de cobrar; no se borra nada.
create or replace function private.store_can_charge(p_store uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select s.active and 2 + (select count(*) from public.stores o where o.merchant_id = s.merchant_id and (o.created_at, o.id) < (s.created_at, s.id))
    <= private.store_limit(s.merchant_id)
  from public.stores s where s.id = p_store
$$;

create or replace function private.trg_store_limit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.merchants where id = new.merchant_id for update;
  if 2 + (select count(*) from public.stores where merchant_id = new.merchant_id) > private.store_limit(new.merchant_id) then
    raise exception 'store_limit';
  end if;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists stores_limit on public.stores;
create trigger stores_limit before insert on public.stores for each row execute function private.trg_store_limit();

-- El comercio de un producto o enlace se elige al crearlo y es de la misma cuenta.
create or replace function private.trg_store_ref() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.store_id is distinct from old.store_id then raise exception 'store_fixed'; end if;
  if tg_op = 'INSERT' and new.store_id is not null and not exists (select 1 from public.stores where id = new.store_id and merchant_id = new.merchant_id) then
    raise exception 'store_invalid';
  end if;
  if tg_table_name = 'payment_links' then
    if new.product_id is not null and exists (select 1 from public.products p where p.id = new.product_id and p.store_id is distinct from new.store_id) then
      raise exception 'store_product';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists products_store on public.products;
create trigger products_store before insert or update on public.products for each row execute function private.trg_store_ref();
drop trigger if exists links_store on public.payment_links;
create trigger links_store before insert or update on public.payment_links for each row execute function private.trg_store_ref();

-- Crear orden: el comercio sale del enlace o de la clave de la API (p_store).
drop function if exists public.engine_create_order(uuid, text, numeric, text, uuid, uuid, text, integer, text, text, text);
create or replace function public.engine_create_order(p_merchant uuid, p_method text, p_amount numeric, p_currency text, p_link uuid default null, p_product uuid default null, p_product_name text default '', p_qty integer default 1, p_customer_name text default '', p_customer_email text default '', p_reference text default '', p_store uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype; pl public.plans%rowtype; lim int; o public.orders%rowtype; v_store uuid := p_store;
begin
  select * into m from public.merchants where id = p_merchant;
  if not found or m.account_status <> 'active' or m.status <> 'active' then raise exception 'merchant_inactive'; end if;
  if m.plan_expires_at is not null and m.plan_expires_at <= now() and not private.is_exempt(m) then raise exception 'merchant_inactive'; end if;
  if p_link is not null then select store_id into v_store from public.payment_links where id = p_link and merchant_id = m.id; end if;
  if v_store is not null and not coalesce((select private.store_can_charge(v_store) from public.stores where id = v_store and merchant_id = m.id), false) then
    raise exception 'merchant_inactive';
  end if;
  if p_method = 'transfer' then
    if not m.accepts_transfer or p_currency <> 'PYG' then raise exception 'method_unavailable'; end if;
    if not exists (select 1 from public.bank_accounts where merchant_id = m.id and bank = 'Solar Banco' and active) then raise exception 'method_unavailable'; end if;
  elsif p_method = 'binance' then
    if not m.accepts_binance or p_currency <> 'USD' then raise exception 'method_unavailable'; end if;
  else raise exception 'method_unavailable'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'invalid_amount'; end if;
  if m.plan_id is not null then
    select * into pl from public.plans where id = m.plan_id;
    lim := case p_method when 'transfer' then pl.included_verifications else pl.included_binance end;
    if lim is not null and private.usage_this_month(m.id, p_method) >= lim then raise exception 'quota_exceeded'; end if;
  end if;
  insert into public.orders (merchant_id, store_id, link_id, product_id, product_name, qty, customer_name, customer_email, amount, currency, method, reference, expires_at)
  values (m.id, v_store, p_link, p_product, coalesce(p_product_name, ''), greatest(coalesce(p_qty, 1), 1), coalesce(p_customer_name, ''), coalesce(p_customer_email, ''), p_amount, p_currency, p_method, coalesce(p_reference, ''), now() + make_interval(mins => m.order_expiry_min))
  returning * into o;
  return jsonb_build_object('id', o.id, 'number', o.number, 'token', o.public_token, 'expires_at', o.expires_at);
end $$;
revoke all on function public.engine_create_order(uuid, text, numeric, text, uuid, uuid, text, integer, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.engine_create_order(uuid, text, numeric, text, uuid, uuid, text, integer, text, text, text, uuid) to service_role;

-- Una clave de API por comercio.
drop function if exists public.rotate_api_key();
create or replace function public.rotate_api_key(p_store uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare v_merchant uuid; v_secret text := 'pn_sec_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select id into v_merchant from public.merchants where owner_id = (select auth.uid());
  if v_merchant is null or not private.owns_merchant(v_merchant) then raise exception 'Comercio no encontrado'; end if;
  if p_store is not null and not exists (select 1 from public.stores where id = p_store and merchant_id = v_merchant) then raise exception 'Comercio no encontrado'; end if;
  delete from public.api_keys where merchant_id = v_merchant and store_id is not distinct from p_store;
  insert into public.api_keys (merchant_id, store_id, hint, secret_hash)
  values (v_merchant, p_store, left(v_secret, 11) || '…' || right(v_secret, 4), sha256(convert_to(v_secret, 'utf8')));
  return v_secret;
end $$;
revoke all on function public.rotate_api_key(uuid) from public, anon;
grant execute on function public.rotate_api_key(uuid) to authenticated;
grant select (store_id) on public.api_keys to authenticated;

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
  return jsonb_build_object('merchant_id', k.merchant_id, 'store_id', k.store_id, 'limited', v_n > 60,
    'active', m.status = 'active' and m.account_status = 'active' and (k.store_id is null or private.store_can_charge(k.store_id)));
end $$;
revoke all on function public.engine_api_auth(bytea) from public, anon, authenticated;
grant execute on function public.engine_api_auth(bytea) to service_role;

-- Webhooks: el primer comercio usa webhook_endpoints; los demás, los datos de su fila en stores.
create or replace function private.trg_order_webhook() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_url text; v_events text[]; ev text[]; e text;
begin
  if tg_op = 'INSERT' then ev := array['order.created'];
  elsif new.status is distinct from old.status then
    ev := case new.status
      when 'verified' then array['order.paid', 'order.verified'] when 'review' then array['order.paid', 'order.review']
      when 'rejected' then array['order.rejected'] when 'expired' then array['order.expired'] else array[]::text[] end;
  else return new; end if;
  if new.store_id is null then
    select url, events into v_url, v_events from public.webhook_endpoints where merchant_id = new.merchant_id and active;
  else
    select webhook_url, webhook_events into v_url, v_events from public.stores where id = new.store_id and webhook_active;
  end if;
  if v_url is null then return new; end if;
  foreach e in array ev loop
    if e = any (v_events) then
      insert into public.webhook_deliveries (merchant_id, order_id, event, url, next_attempt_at) values (new.merchant_id, new.id, e, v_url, now() + interval '3 seconds');
    end if;
  end loop;
  return new;
end $$;

create or replace function public.engine_webhooks_pending(p_limit int default 20)
returns table (id uuid, url text, secret text, body text, attempts int) language sql security definer set search_path = '' as $$
  with due as (
    select d.id from public.webhook_deliveries d
    where d.delivered_at is null and d.next_attempt_at is not null and d.next_attempt_at <= now()
    order by d.next_attempt_at limit greatest(1, least(p_limit, 50)) for update skip locked
  ), leased as (
    update public.webhook_deliveries d set next_attempt_at = now() + interval '2 minutes' from due where d.id = due.id returning d.*
  )
  select l.id, coalesce(s.webhook_url, w.url), coalesce(s.webhook_secret, w.secret),
    jsonb_build_object('id', 'evt_' || replace(l.id::text, '-', ''), 'type', l.event, 'created_at', l.created_at, 'data', private.order_payload(o))::text,
    l.attempts
  from leased l
  join public.orders o on o.id = l.order_id
  left join public.stores s on s.id = o.store_id and s.webhook_active and s.webhook_url is not null
  left join public.webhook_endpoints w on o.store_id is null and w.merchant_id = l.merchant_id and w.active
  where s.id is not null or w.id is not null
$$;
revoke all on function public.engine_webhooks_pending(int) from public, anon, authenticated;
grant execute on function public.engine_webhooks_pending(int) to service_role;

-- El comprador ve el nombre y el logo del comercio al que le paga.
create or replace function public.engine_order_view(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders%rowtype; m public.merchants%rowtype; s public.stores%rowtype; b public.bank_accounts%rowtype; bn public.binance_accounts%rowtype;
begin
  select * into o from public.orders where public_token = p_token;
  if not found then return null; end if;
  select * into m from public.merchants where id = o.merchant_id;
  select * into s from public.stores where id = o.store_id;
  select * into b from public.bank_accounts where merchant_id = o.merchant_id and bank = 'Solar Banco' and active order by created_at limit 1;
  select * into bn from public.binance_accounts where merchant_id = o.merchant_id;
  return jsonb_build_object(
    'number', o.number, 'status', o.status, 'amount', o.amount, 'currency', o.currency, 'method', o.method,
    'expires_at', o.expires_at, 'review_reason', null, 'product_name', o.product_name,
    'merchant', jsonb_build_object('name', coalesce(s.name, m.trade_name), 'logo', case when s.id is null then m.logo_path else s.logo_path end),
    'receiving', case
      when o.method = 'transfer' and b.id is not null then jsonb_build_object('bank', b.bank, 'holder', b.holder, 'type', b.account_type, 'number', b.number, 'document', b.document)
      when o.method = 'binance' and bn.id is not null then jsonb_build_object('pay_id', bn.pay_id, 'nickname', bn.nickname)
      else null end,
    'entities', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'icon', e.icon_path, 'kind', e.payer_id_kind) order by e.sort, e.name), '[]'::jsonb) from public.bank_entities e where e.active)
  );
end $$;

-- Nombre y logo para la pantalla de un enlace de pago de un comercio adicional.
create or replace function public.link_store(p_merchant text, p_link text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', s.name, 'logo_path', s.logo_path)
  from public.merchants m join public.payment_links l on l.merchant_id = m.id join public.stores s on s.id = l.store_id
  where m.slug = p_merchant and l.slug = p_link and l.active
$$;
revoke all on function public.link_store(text, text) from public;
grant execute on function public.link_store(text, text) to anon, authenticated, service_role;

-- El aviso de Telegram dice de qué comercio es, si la cuenta tiene más de uno.
create or replace function private.trg_order_notify() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_kind text; v_body text;
begin
  if new.status is not distinct from old.status or new.status not in ('verified', 'review', 'rejected') then return new; end if;
  select owner_id into v_owner from public.merchants where id = new.merchant_id;
  v_kind := case new.status when 'verified' then 'payment_verified' when 'review' then 'payment_review' else 'payment_rejected' end;
  v_body := case new.status when 'verified' then '✅ Pago verificado' when 'review' then '⚠️ Pago en revisión' else '❌ Pago rechazado' end
    || E'\nCliente: ' || coalesce(nullif(new.customer_email, ''), nullif(new.customer_name, ''), 'sin correo')
    || E'\nOrden: ORD-' || new.number
    || E'\nMonto: ' || case when new.currency = 'USD'
         then 'US$ ' || translate(to_char(new.amount, 'FM999,999,990.00'), ',.', '.,')
         else private.fmt_pyg(new.amount) end
    || E'\nMétodo de pago: ' || case new.method when 'binance' then 'Binance Pay' else 'Transferencia bancaria' end
    || E'\nTipo de orden: ' || case
         when new.plan_id is not null then 'Pago de plan'
         when new.origin = 'api' then 'Creada vía API'
         else 'Enlace de pago' end;
  if new.method = 'binance' and coalesce(new.reference, '') <> '' then
    v_body := v_body || E'\nOrder ID: ' || new.reference;
  end if;
  if exists (select 1 from public.stores where merchant_id = new.merchant_id) then
    v_body := v_body || E'\nComercio: ' || coalesce((select name from public.stores where id = new.store_id), (select trade_name from public.merchants where id = new.merchant_id));
  end if;
  if new.status = 'review' then
    v_body := v_body || E'\nMotivo: ' || coalesce(nullif(new.review_reason, ''), 'el pago no coincide del todo');
  end if;
  perform private.notify_payment(v_owner, v_kind, v_body, new.receipt_path);
  return new;
end $$;
