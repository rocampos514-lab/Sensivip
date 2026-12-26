-- Cobro de planes dentro de Paynext: el comercio paga con el mismo checkout, a la cuenta del comercio de la plataforma.
-- Al verificarse el pago el plan queda activo por un mes; al vencer, el comercio pasa a "paused" solo.

alter table public.merchants
  add column if not exists plan_expires_at timestamptz,
  add column if not exists is_platform boolean not null default false,
  add column if not exists expiring_notified_at timestamptz,
  add column if not exists overdue_notified_at timestamptz;
create unique index if not exists merchants_one_platform on public.merchants (is_platform) where is_platform;

alter table public.merchants drop constraint if exists merchants_account_status_check;
alter table public.merchants add constraint merchants_account_status_check
  check (account_status in ('onboarding', 'pending_review', 'active', 'paused', 'suspended'));

alter table public.plans add column if not exists price_usd numeric(18,2) check (price_usd > 0);

alter table public.orders
  add column if not exists plan_id uuid references public.plans(id) on delete set null,
  add column if not exists payer_merchant_id uuid references public.merchants(id) on delete set null;
create index if not exists orders_payer_merchant on public.orders (payer_merchant_id) where payer_merchant_id is not null;

-- Tipos de aviso nuevos
create or replace function private.notification_types(p_admin boolean) returns text[] language sql immutable set search_path = '' as $$
  select case when p_admin
    then array['payment_verified', 'payment_review', 'account_approved', 'plan_status', 'admin_new_merchant', 'admin_activation_request', 'admin_plan_paid', 'admin_plan_expiry']
    else array['payment_verified', 'payment_review', 'account_approved', 'plan_status'] end
$$;

create or replace function private.fmt_date(t timestamptz) returns text language sql immutable set search_path = '' as $$
  select to_char(t at time zone 'America/Asuncion', 'DD/MM/YYYY HH24:MI')
$$;

-- Un comercio de la plataforma nunca vence ni cuenta como comercio pagador.
create or replace function private.is_exempt(p_merchant public.merchants) returns boolean language sql stable security definer set search_path = '' as $$
  select p_merchant.is_platform or exists (select 1 from public.profiles where id = p_merchant.owner_id and is_admin)
$$;

-- Pago verificado de un plan: activa o renueva un mes.
create or replace function private.trg_plan_paid() returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype; pl public.plans%rowtype; v_exp timestamptz;
begin
  if new.status <> 'verified' or old.status = 'verified' or new.plan_id is null or new.payer_merchant_id is null then return new; end if;
  select * into m from public.merchants where id = new.payer_merchant_id for update;
  if not found then return new; end if;
  select * into pl from public.plans where id = new.plan_id;
  v_exp := case when m.account_status = 'active' and m.plan_expires_at is not null and m.plan_expires_at > now()
    then m.plan_expires_at + interval '1 month' else now() + interval '1 month' end;
  update public.merchants set plan_id = new.plan_id, plan_expires_at = v_exp, expiring_notified_at = null, overdue_notified_at = null,
    account_status = case when account_status = 'suspended' then 'suspended' else 'active' end
    where id = m.id;
  perform private.notify_user(m.owner_id, 'plan_status', 'Pago de plan recibido: ' || coalesce(pl.name, 'plan') || E'\nTu comercio está activo hasta el ' || private.fmt_date(v_exp) || '.');
  perform private.notify_admins('admin_plan_paid', 'Plan pagado: ' || coalesce(nullif(m.trade_name, ''), 'comercio') || ' · ' || coalesce(pl.name, 'plan') || E'\nVence el ' || private.fmt_date(v_exp) || '.');
  return new;
end $$;
drop trigger if exists orders_plan_paid on public.orders;
create trigger orders_plan_paid after update of status on public.orders for each row execute function private.trg_plan_paid();

-- Activación manual por el administrador: si no hay fecha de vencimiento, cuenta un mes desde ahora.
create or replace function public.admin_set_account_status(p_merchant uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
declare m public.merchants%rowtype;
begin
  if not private.is_admin() then raise exception 'Sin permiso'; end if;
  if p_status not in ('onboarding', 'pending_review', 'active', 'paused', 'suspended') then raise exception 'Estado inválido'; end if;
  select * into m from public.merchants where id = p_merchant;
  if not found then raise exception 'Comercio no encontrado'; end if;
  update public.merchants set account_status = p_status,
    plan_expires_at = case when p_status = 'active' and not private.is_exempt(m) and m.plan_id is not null and (m.plan_expires_at is null or m.plan_expires_at <= now()) then now() + interval '1 month' else m.plan_expires_at end,
    expiring_notified_at = case when p_status = 'active' then null else expiring_notified_at end,
    overdue_notified_at = case when p_status = 'active' then null else overdue_notified_at end
    where id = p_merchant;
end $$;
revoke all on function public.admin_set_account_status(uuid, text) from public, anon;
grant execute on function public.admin_set_account_status(uuid, text) to authenticated;

-- Pausa y avisos. Lo ejecuta pg_cron cada minuto.
create or replace function public.engine_expire_plans() returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select * from public.merchants m where m.account_status = 'active' and m.plan_expires_at is not null and m.plan_expires_at <= now() and not private.is_exempt(m) for update loop
    update public.merchants set account_status = 'paused' where id = r.id;
    perform private.notify_user(r.owner_id, 'plan_status', 'Tu plan venció y tu comercio quedó en pausa. Renová desde el panel para volver a cobrar.');
    perform private.notify_admins('admin_plan_expiry', 'Plan vencido: ' || coalesce(nullif(r.trade_name, ''), 'comercio') || ' quedó en pausa.');
  end loop;
  for r in select * from public.merchants m where m.account_status = 'active' and m.plan_expires_at > now() and m.plan_expires_at <= now() + interval '3 days' and m.expiring_notified_at is null and not private.is_exempt(m) for update loop
    update public.merchants set expiring_notified_at = now() where id = r.id;
    perform private.notify_user(r.owner_id, 'plan_status', 'Tu plan vence el ' || private.fmt_date(r.plan_expires_at) || '. Renovalo desde el panel para no pausar tus cobros.');
  end loop;
  for r in select * from public.merchants m where m.account_status = 'paused' and m.plan_expires_at is not null and m.plan_expires_at <= now() - interval '3 days' and m.overdue_notified_at is null and not private.is_exempt(m) for update loop
    update public.merchants set overdue_notified_at = now() where id = r.id;
    perform private.notify_admins('admin_plan_expiry', 'Pasaron 3 días sin renovar: ' || coalesce(nullif(r.trade_name, ''), 'comercio') || E'.\nSuspendé su llave en la VPS.');
  end loop;
end $$;
revoke all on function public.engine_expire_plans() from public, anon, authenticated;
grant execute on function public.engine_expire_plans() to service_role;

-- Un comercio con el plan vencido no crea órdenes aunque el minuto de pausa todavía no haya corrido.
create or replace function public.engine_create_order(p_merchant uuid, p_method text, p_amount numeric, p_currency text, p_link uuid default null, p_product uuid default null, p_product_name text default '', p_qty integer default 1, p_customer_name text default '', p_customer_email text default '', p_reference text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype; pl public.plans%rowtype; lim int; o public.orders%rowtype;
begin
  select * into m from public.merchants where id = p_merchant;
  if not found or m.account_status <> 'active' or m.status <> 'active' then raise exception 'merchant_inactive'; end if;
  if m.plan_expires_at is not null and m.plan_expires_at <= now() and not private.is_exempt(m) then raise exception 'merchant_inactive'; end if;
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
revoke all on function public.engine_create_order(uuid, text, numeric, text, uuid, uuid, text, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.engine_create_order(uuid, text, numeric, text, uuid, uuid, text, integer, text, text, text) to service_role;

-- Tarea programada (cada minuto)
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'paynext-expire-plans';
select cron.schedule('paynext-expire-plans', '* * * * *', $$select public.engine_expire_plans()$$);
