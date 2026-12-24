-- Créditos: verificaciones sueltas que se compran cuando no alcanza el cupo del plan. Una verificación cuesta un crédito,
-- se usan solo después del cupo del mes y no vencen. Requiere 0032.

alter table public.merchants add column if not exists credits int not null default 0 check (credits >= 0);
alter table public.orders add column if not exists credit_qty int check (credit_qty > 0);
alter table public.usage_events add column if not exists from_credit boolean not null default false;

-- Precio del crédito (una sola fila); lo cambia el administrador desde Planes.
create table if not exists public.credit_settings (
  id boolean primary key default true check (id),
  price_pyg int not null check (price_pyg > 0),
  price_usd numeric(10,4) check (price_usd > 0),
  min_qty int not null default 100 check (min_qty between 1 and 100000)
);
insert into public.credit_settings (price_pyg, price_usd, min_qty) values (150, 0.025, 100) on conflict (id) do nothing;
alter table public.credit_settings enable row level security;
drop policy if exists credit_settings_select on public.credit_settings;
create policy credit_settings_select on public.credit_settings for select to authenticated using (true);
drop policy if exists credit_settings_update on public.credit_settings;
create policy credit_settings_update on public.credit_settings for update to authenticated using (private.is_admin()) with check (private.is_admin());
revoke all on public.credit_settings from anon, authenticated;
grant select, update on public.credit_settings to authenticated;
grant all on public.credit_settings to service_role;

-- El cupo del plan no incluye lo pagado con créditos.
create or replace function private.usage_this_month(p_merchant uuid, p_method text) returns int language sql stable set search_path = '' as $$
  select count(*)::int from public.usage_events
  where merchant_id = p_merchant and method = p_method and not from_credit
    and counted_at >= (select period_from from private.usage_period(p_merchant))
$$;

-- Cada verificación que ya no entra en el cupo descuenta un crédito.
create or replace function private.trg_use_credit() returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype; lim int;
begin
  select * into m from public.merchants where id = new.merchant_id for update;
  if m.plan_id is null or m.credits <= 0 then return new; end if;
  select case new.method when 'transfer' then included_verifications else included_binance end into lim from public.plans where id = m.plan_id;
  if lim is null then return new; end if;
  -- El conteo ya incluye esta verificación.
  if private.usage_this_month(m.id, new.method) > lim then
    update public.usage_events set from_credit = true where order_id = new.order_id;
    update public.merchants set credits = credits - 1 where id = m.id;
  end if;
  return new;
end $$;
drop trigger if exists usage_use_credit on public.usage_events;
create trigger usage_use_credit after insert on public.usage_events for each row execute function private.trg_use_credit();

create or replace function private.trg_credits_paid() returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype;
begin
  if new.status <> 'verified' or old.status = 'verified' or new.credit_qty is null or new.payer_merchant_id is null then return new; end if;
  update public.merchants set credits = credits + new.credit_qty where id = new.payer_merchant_id returning * into m;
  if not found then return new; end if;
  perform private.notify_user(m.owner_id, 'plan_status', 'Se acreditaron ' || new.credit_qty || ' créditos. Saldo: ' || m.credits || '.');
  perform private.notify_admins('admin_plan_paid', 'Créditos vendidos: ' || new.credit_qty || ' a ' || coalesce(nullif(m.trade_name, ''), 'comercio') || '.');
  return new;
end $$;
drop trigger if exists orders_credits_paid on public.orders;
create trigger orders_credits_paid after update of status on public.orders for each row execute function private.trg_credits_paid();

-- Con créditos disponibles se siguen creando cobros aunque el cupo del mes esté completo.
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
    if lim is not null and private.usage_this_month(m.id, p_method) >= lim and m.credits <= 0 then raise exception 'quota_exceeded'; end if;
  end if;
  insert into public.orders (merchant_id, store_id, link_id, product_id, product_name, qty, customer_name, customer_email, amount, currency, method, reference, expires_at)
  values (m.id, v_store, p_link, p_product, coalesce(p_product_name, ''), greatest(coalesce(p_qty, 1), 1), coalesce(p_customer_name, ''), coalesce(p_customer_email, ''), p_amount, p_currency, p_method, coalesce(p_reference, ''), now() + make_interval(mins => m.order_expiry_min))
  returning * into o;
  return jsonb_build_object('id', o.id, 'number', o.number, 'token', o.public_token, 'expires_at', o.expires_at);
end $$;
