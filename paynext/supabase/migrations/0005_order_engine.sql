-- Motor de órdenes y aprobación de transferencias de Solar Banco.
-- Todo el motor es solo para service_role (funciones Edge y worker). Los clientes
-- solo leen sus órdenes y avisos por RLS.

alter table public.orders
  add column if not exists public_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  add column if not exists entity_id uuid references public.bank_entities(id) on delete set null,
  add column if not exists payer_identifier text not null default '',
  add column if not exists payer_submitted_at timestamptz;
create unique index if not exists orders_public_token_key on public.orders (public_token);
create index if not exists orders_pending_idx on public.orders (merchant_id, status, amount) where status in ('pending', 'expired');

-- Avisos de transferencia recibida leídos del correo del comercio.
create table public.bank_notices (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  operation_number text not null check (operation_number ~ '^[0-9]{6,20}$'),
  message_id text,
  received_at timestamptz not null,
  payer_name text not null default '',
  payer_account text not null default '',
  entity_name text not null default '',
  amount numeric(18,2) not null check (amount > 0),
  currency text not null default 'PYG' check (currency = 'PYG'),
  credit_account text not null default '',
  status text not null default 'unmatched' check (status in ('unmatched', 'matched', 'review', 'ambiguous')),
  order_id uuid references public.orders(id) on delete set null,
  detail text not null default '',
  created_at timestamptz not null default now(),
  unique (merchant_id, operation_number)
);
create unique index bank_notices_message_key on public.bank_notices (merchant_id, message_id) where message_id is not null;
create index on public.bank_notices (merchant_id, status, amount);
alter table public.bank_notices enable row level security;
create policy notices_select on public.bank_notices for select to authenticated using (private.owns_merchant(merchant_id) or private.is_admin());
revoke all on public.bank_notices from anon, authenticated;
grant select (id, merchant_id, operation_number, received_at, entity_name, amount, currency, status, order_id, detail, created_at) on public.bank_notices to authenticated;

-- Una verificación consumida por orden aprobada (base del límite mensual del plan).
create table public.usage_events (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  method text not null check (method in ('transfer', 'binance')),
  counted_at timestamptz not null default now()
);
create index on public.usage_events (merchant_id, method, counted_at);
alter table public.usage_events enable row level security;
create policy usage_select on public.usage_events for select to authenticated using (private.owns_merchant(merchant_id) or private.is_admin());
revoke all on public.usage_events from anon, authenticated;
grant select on public.usage_events to authenticated;

-- ---------- Utilidades ----------
create or replace function private.norm(t text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(translate(lower(coalesce(t, '')), 'áéíóúüñ', 'aeiouun'), '\s+', ' ', 'g'))
$$;
create or replace function private.digits(t text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(coalesce(t, ''), '\D', '', 'g')
$$;
-- Todas las palabras del nombre del comprador deben figurar en el del banco (el banco escribe APELLIDO NOMBRE).
create or replace function private.names_match(buyer text, bank text) returns boolean language plpgsql immutable set search_path = '' as $$
declare w text; b text := ' ' || private.norm(bank) || ' ';
begin
  if private.norm(buyer) = '' then return false; end if;
  foreach w in array string_to_array(private.norm(buyer), ' ') loop
    if position(' ' || w || ' ' in b) = 0 then return false; end if;
  end loop;
  return true;
end $$;
create or replace function private.usage_this_month(p_merchant uuid, p_method text) returns int language sql stable set search_path = '' as $$
  select count(*)::int from public.usage_events
  where merchant_id = p_merchant and method = p_method
    and counted_at >= date_trunc('month', now() at time zone 'America/Asuncion') at time zone 'America/Asuncion'
$$;

-- Devuelve null si la orden y el aviso coinciden en todo; si no, el primer dato que difiere.
create or replace function private.mismatch(o public.orders, n public.bank_notices) returns text language plpgsql stable set search_path = '' as $$
declare e public.bank_entities%rowtype; m public.merchants%rowtype; pd text := private.digits(n.payer_account);
begin
  select * into m from public.merchants where id = o.merchant_id;
  select * into e from public.bank_entities where id = o.entity_id;
  if o.status = 'expired' or n.received_at > o.expires_at then return 'El pago llegó después del vencimiento de la orden'; end if;
  if e.id is null or private.norm(e.email_name) <> private.norm(n.entity_name) then return 'La entidad del aviso no coincide con la elegida por el comprador'; end if;
  if e.payer_id_kind = 'account_full' then
    if private.digits(o.payer_identifier) <> pd then return 'La cuenta de origen no coincide'; end if;
  elsif right(pd, 4) <> right(private.digits(o.payer_identifier), 4) then
    return 'Los últimos dígitos de la cuenta de origen no coinciden';
  end if;
  if m.require_name and private.norm(o.customer_name) <> '' and not private.names_match(o.customer_name, n.payer_name) then
    return 'El nombre del pagador no coincide';
  end if;
  if not exists (select 1 from public.bank_accounts b where b.merchant_id = o.merchant_id and b.bank = 'Solar Banco'
      and (private.digits(b.number) = private.digits(n.credit_account) or (length(private.digits(n.credit_account)) between 1 and 8 and private.digits(b.number) like '%' || private.digits(n.credit_account)))) then
    return 'La cuenta acreditada no es la del comercio';
  end if;
  return null;
end $$;

create or replace function private.approve(p_order uuid, p_notice uuid) returns boolean language plpgsql set search_path = '' as $$
declare n public.bank_notices%rowtype;
begin
  update public.bank_notices set status = 'matched', order_id = p_order, detail = '' where id = p_notice and status in ('unmatched', 'review') returning * into n;
  if not found then return false; end if;
  update public.orders set status = 'verified', verified_at = now(), detected_at = n.received_at, from_bank = n.entity_name, reference = n.operation_number, review_reason = null
    where id = p_order and status = 'pending';
  if not found then
    update public.bank_notices set status = 'unmatched', order_id = null where id = p_notice;
    return false;
  end if;
  insert into public.usage_events (merchant_id, order_id, method) select merchant_id, id, method from public.orders where id = p_order on conflict (order_id) do nothing;
  return true;
end $$;

-- Evalúa los pares (orden, aviso) candidatos del comercio: aprueba si hay una única
-- coincidencia total y pasa a revisión si hay una única coincidencia parcial del mismo monto.
create or replace function private.settle(p_merchant uuid, p_order uuid, p_notice uuid) returns text language plpgsql set search_path = '' as $$
declare m public.merchants%rowtype; o public.orders%rowtype; n public.bank_notices%rowtype;
  full_o uuid[] := '{}'; full_n uuid[] := '{}'; near_o uuid[] := '{}'; near_n uuid[] := '{}'; near_r text[] := '{}';
  rec record; r text;
begin
  select * into m from public.merchants where id = p_merchant;
  for rec in
    select ord.id as oid, nt.id as nid
    from public.orders ord join public.bank_notices nt on nt.merchant_id = ord.merchant_id
    where ord.merchant_id = p_merchant and ord.method = 'transfer' and ord.payer_submitted_at is not null
      and ord.status in ('pending', 'expired') and nt.status in ('unmatched', 'review')
      and abs(ord.amount - nt.amount) <= m.tolerance_pyg
      and (p_order is null or ord.id = p_order) and (p_notice is null or nt.id = p_notice)
      and nt.received_at >= ord.created_at - interval '10 minutes'
      and nt.received_at <= coalesce(ord.expires_at, now()) + interval '1 day'
    order by ord.created_at
  loop
    select * into o from public.orders where id = rec.oid;
    select * into n from public.bank_notices where id = rec.nid;
    r := private.mismatch(o, n);
    if r is null then
      full_o := full_o || rec.oid; full_n := full_n || rec.nid;
    else
      near_o := near_o || rec.oid; near_n := near_n || rec.nid; near_r := near_r || r;
    end if;
  end loop;

  if cardinality(full_o) = 1 then
    if private.approve(full_o[1], full_n[1]) then return 'verified'; end if;
    return 'pending';
  elsif cardinality(full_o) > 1 then
    update public.bank_notices set status = 'ambiguous', detail = 'Coincide con más de una orden' where id = any (full_n) and status = 'unmatched';
    update public.orders set status = 'review', review_reason = 'Más de una orden coincide con el mismo aviso' where id = any (full_o) and status = 'pending';
    return 'ambiguous';
  elsif cardinality(near_o) = 1 then
    update public.orders set status = 'review', review_reason = near_r[1] where id = near_o[1] and status in ('pending', 'expired');
    update public.bank_notices set status = 'review', order_id = near_o[1], detail = near_r[1] where id = near_n[1] and status = 'unmatched';
    return 'review';
  end if;
  return 'pending';
end $$;

-- ---------- API del motor (solo service_role) ----------
create or replace function public.engine_create_order(
  p_merchant uuid, p_method text, p_amount numeric, p_currency text,
  p_link uuid default null, p_product uuid default null, p_product_name text default '', p_qty int default 1,
  p_customer_name text default '', p_customer_email text default '', p_reference text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype; pl public.plans%rowtype; lim int; o public.orders%rowtype;
begin
  select * into m from public.merchants where id = p_merchant;
  if not found or m.account_status <> 'active' or m.status <> 'active' then raise exception 'merchant_inactive'; end if;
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
  insert into public.orders (merchant_id, link_id, product_id, product_name, qty, customer_name, customer_email, amount, currency, method, reference, expires_at)
  values (m.id, p_link, p_product, coalesce(p_product_name, ''), greatest(coalesce(p_qty, 1), 1), coalesce(p_customer_name, ''), coalesce(p_customer_email, ''), p_amount, p_currency, p_method, coalesce(p_reference, ''), now() + make_interval(mins => m.order_expiry_min))
  returning * into o;
  return jsonb_build_object('id', o.id, 'number', o.number, 'token', o.public_token, 'expires_at', o.expires_at);
end $$;

-- El comprador elige su entidad y declara desde qué cuenta transfirió. Si el aviso ya llegó, se aprueba ahí mismo.
create or replace function public.engine_set_payer(p_token text, p_entity uuid, p_identifier text, p_name text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; e public.bank_entities%rowtype; ident text := private.digits(p_identifier);
begin
  select * into o from public.orders where public_token = p_token for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.method <> 'transfer' then raise exception 'wrong_method'; end if;
  if o.status <> 'pending' then return o.status; end if;
  if o.expires_at < now() then update public.orders set status = 'expired' where id = o.id; return 'expired'; end if;
  select * into e from public.bank_entities where id = p_entity and active;
  if not found then raise exception 'invalid_entity'; end if;
  if e.payer_id_kind = 'account_full' then
    if length(ident) not between 6 and 20 then raise exception 'invalid_identifier'; end if;
  elsif length(ident) <> 4 then raise exception 'invalid_identifier';
  end if;
  update public.orders set entity_id = e.id, payer_identifier = ident, customer_name = case when btrim(coalesce(p_name, '')) <> '' then btrim(p_name) else customer_name end, payer_submitted_at = now() where id = o.id;
  perform private.settle(o.merchant_id, o.id, null);
  return (select status from public.orders where id = o.id);
end $$;

-- El worker registra un aviso leído del correo. Es idempotente por número de operación y message-id.
create or replace function public.engine_ingest_notice(
  p_merchant uuid, p_operation text, p_message_id text, p_received_at timestamptz, p_payer_name text,
  p_payer_account text, p_entity text, p_amount numeric, p_credit_account text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare nid uuid; res text;
begin
  insert into public.bank_notices (merchant_id, operation_number, message_id, received_at, payer_name, payer_account, entity_name, amount, credit_account)
  values (p_merchant, p_operation, nullif(p_message_id, ''), p_received_at, coalesce(p_payer_name, ''), coalesce(p_payer_account, ''), coalesce(p_entity, ''), p_amount, coalesce(p_credit_account, ''))
  on conflict do nothing returning id into nid;
  if nid is null then return jsonb_build_object('result', 'duplicate'); end if;
  res := private.settle(p_merchant, null, nid);
  return jsonb_build_object('result', res, 'notice', nid);
end $$;

create or replace function public.engine_expire_orders() returns int language sql security definer set search_path = '' as $$
  with x as (update public.orders set status = 'expired' where status = 'pending' and expires_at < now() returning 1) select count(*)::int from x
$$;

-- Lo que ve el comprador en el checkout (sin datos de otras órdenes ni del comercio más allá de lo necesario).
create or replace function public.engine_order_view(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders%rowtype; m public.merchants%rowtype; b public.bank_accounts%rowtype;
begin
  select * into o from public.orders where public_token = p_token;
  if not found then return null; end if;
  select * into m from public.merchants where id = o.merchant_id;
  select * into b from public.bank_accounts where merchant_id = o.merchant_id and bank = 'Solar Banco' and active order by created_at limit 1;
  return jsonb_build_object(
    'number', o.number, 'status', o.status, 'amount', o.amount, 'currency', o.currency, 'method', o.method,
    'expires_at', o.expires_at, 'review_reason', null, 'product_name', o.product_name,
    'merchant', jsonb_build_object('name', m.trade_name, 'logo', m.logo_path),
    'receiving', case when o.method = 'transfer' and b.id is not null then jsonb_build_object('bank', b.bank, 'holder', b.holder, 'type', b.account_type, 'number', b.number) else null end,
    'entities', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'icon', e.icon_path, 'kind', e.payer_id_kind) order by e.sort, e.name), '[]'::jsonb) from public.bank_entities e where e.active)
  );
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.engine_create_order(uuid, text, numeric, text, uuid, uuid, text, int, text, text, text)',
    'public.engine_set_payer(text, uuid, text, text)',
    'public.engine_ingest_notice(uuid, text, text, timestamptz, text, text, text, numeric, text)',
    'public.engine_expire_orders()',
    'public.engine_order_view(text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
