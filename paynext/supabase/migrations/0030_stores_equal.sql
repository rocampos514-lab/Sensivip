-- Todos los comercios se configuran igual: cada uno tiene rubro y se puede pausar por separado,
-- también el primero. Pausar la cuenta (merchants.status) sigue pausando todos. Se puede ejecutar más de una vez.
alter table public.merchants add column if not exists primary_active boolean not null default true;
grant update (primary_active) on public.merchants to authenticated;
alter table public.stores add column if not exists category text not null default 'Otro' check (length(category) <= 60);
grant insert (category), update (category) on public.stores to authenticated;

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
  -- El primer comercio pausado deja de cobrar. El cobro de planes (plataforma, sin link) no depende de esto.
  if v_store is null and not m.primary_active and not (m.is_platform and p_link is null) then raise exception 'merchant_inactive'; end if;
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
    'active', m.status = 'active' and m.account_status = 'active' and (case when k.store_id is null then m.primary_active else private.store_can_charge(k.store_id) end));
end $$;
