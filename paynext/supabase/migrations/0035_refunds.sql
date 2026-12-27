-- Reembolsos pedidos desde el panel (créditos sin usar y plan) y vista de usuarios para administración.
-- Requiere 0032 y 0033. El monto siempre se calcula acá, nunca en el navegador.

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  method text not null check (method in ('transfer', 'binance')),
  destination jsonb not null,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency in ('PYG', 'USD')),
  credits int not null default 0,
  credits_amount numeric(14,2) not null default 0,
  plan_name text,
  plan_amount numeric(14,2) not null default 0,
  plan_used_pct numeric(5,1),
  -- Gasto de gestión retenido (15 %, informado en los términos). El importe a enviar ya lo tiene descontado.
  fee numeric(14,2) not null default 0,
  status text not null default 'pending' check (status in ('pending', 'paid')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists refunds_merchant on public.refunds (merchant_id, created_at desc);
alter table public.refunds enable row level security;
drop policy if exists refunds_select on public.refunds;
create policy refunds_select on public.refunds for select to authenticated using (private.owns_merchant(merchant_id) or private.is_admin());
revoke all on public.refunds from anon, authenticated;
grant select on public.refunds to authenticated;
grant all on public.refunds to service_role;

alter table public.orders add column if not exists refunded_qty int not null default 0;
alter table public.orders add column if not exists refund_id uuid references public.refunds(id) on delete set null;

-- Importe de una compra expresado en la moneda en que se devuelve, según los precios del mismo producto.
create or replace function private.refund_value(p_amount numeric, p_cur text, p_pyg numeric, p_usd numeric, p_to text)
returns numeric language sql immutable set search_path = '' as $$
  select case
    when p_cur = p_to then p_amount
    when coalesce(p_pyg, 0) <= 0 or coalesce(p_usd, 0) <= 0 then null
    when p_to = 'USD' then p_amount * p_usd / p_pyg
    else p_amount * p_pyg / p_usd end
$$;

create or replace function private.refund_calc(p_merchant uuid, p_credits int, p_plan boolean, p_method text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.merchants%rowtype; b public.bank_accounts%rowtype; bn public.binance_accounts%rowtype; pl public.plans%rowtype; cs public.credit_settings%rowtype;
  r record; v_methods jsonb := '[]'::jsonb; v_method text; v_cur text; v_dest jsonb;
  k int := 0; i int := 0; lim int; used int; frac numeric := 0; v numeric;
  plan_total numeric := 0; plan_orders uuid[] := '{}'; plan_months int := 0; plan_ok boolean := false;
  keep constant numeric := 0.85; gross numeric; want int; take int; cred_total numeric := 0; cred_lines jsonb := '[]'::jsonb; cred_taken int := 0; digits int;
begin
  select * into m from public.merchants where id = p_merchant;
  select * into b from public.bank_accounts where merchant_id = m.id and bank = 'Solar Banco' and active order by created_at limit 1;
  select * into bn from public.binance_accounts where merchant_id = m.id;
  if m.accepts_transfer and b.id is not null then v_methods := v_methods || jsonb_build_object('id', 'transfer', 'label', 'Solar Banco · ' || b.number); end if;
  if m.accepts_binance and bn.id is not null then v_methods := v_methods || jsonb_build_object('id', 'binance', 'label', 'Binance Pay · ' || bn.pay_id); end if;
  v_method := coalesce((select e ->> 'id' from jsonb_array_elements(v_methods) e where e ->> 'id' = p_method), v_methods -> 0 ->> 'id');
  v_cur := case when v_method = 'binance' then 'USD' else 'PYG' end;
  digits := case when v_cur = 'USD' then 2 else 0 end;
  v_dest := case v_method
    when 'transfer' then jsonb_build_object('bank', b.bank, 'holder', b.holder, 'type', b.account_type, 'number', b.number, 'document', b.document)
    when 'binance' then jsonb_build_object('pay_id', bn.pay_id, 'nickname', bn.nickname) end;

  -- Plan: los meses que todavía no empezaron se devuelven enteros; el mes en curso, menos la parte usada.
  if m.plan_id is not null and m.plan_expires_at > now() and not private.is_exempt(m) then
    while m.plan_expires_at - make_interval(months => k + 1) > now() loop k := k + 1; end loop;
    select * into pl from public.plans where id = m.plan_id;
    lim := case when m.accepts_transfer then coalesce(pl.included_verifications, 0) else 0 end
         + case when m.accepts_binance then coalesce(pl.included_binance, 0) else 0 end;
    used := private.usage_this_month(m.id, 'transfer') + private.usage_this_month(m.id, 'binance');
    if lim > 0 then frac := least(1, used::numeric / lim); end if;
    for r in select o.id, o.amount, o.currency, p.price_pyg, p.price_usd from public.orders o join public.plans p on p.id = o.plan_id
             where o.payer_merchant_id = m.id and o.status = 'verified' and o.refund_id is null
             order by o.verified_at desc nulls last, o.created_at desc limit k + 1
    loop
      i := i + 1;
      v := private.refund_value(r.amount, r.currency, r.price_pyg, r.price_usd, v_cur);
      if v is null then continue; end if;
      if i = k + 1 then v := v * (1 - frac); else plan_months := plan_months + 1; end if;
      plan_total := plan_total + v;
      plan_orders := plan_orders || r.id;
    end loop;
    plan_total := round(plan_total, digits);
    plan_ok := cardinality(plan_orders) > 0 and plan_total > 0;
  end if;

  -- Créditos sin usar, al precio al que se compraron (los que quedan son los de las compras más nuevas).
  want := least(greatest(coalesce(p_credits, 0), 0), m.credits);
  if want > 0 then
    select * into cs from public.credit_settings;
    for r in select o.id, o.amount, o.currency, o.credit_qty, o.refunded_qty from public.orders o
             where o.payer_merchant_id = m.id and o.status = 'verified' and o.credit_qty > o.refunded_qty
             order by o.verified_at desc nulls last, o.created_at desc
    loop
      exit when want = 0;
      v := private.refund_value(r.amount, r.currency, cs.price_pyg, cs.price_usd, v_cur);
      if v is null then continue; end if;
      take := least(want, r.credit_qty - r.refunded_qty);
      cred_total := cred_total + v * take / r.credit_qty;
      cred_lines := cred_lines || jsonb_build_object('order', r.id, 'qty', take);
      cred_taken := cred_taken + take;
      want := want - take;
    end loop;
    cred_total := round(cred_total, digits);
  end if;

  -- Se descuenta el gasto de gestión de cada parte.
  gross := cred_total + case when p_plan and plan_ok then plan_total else 0 end;
  plan_total := round(plan_total * keep, digits);
  cred_total := round(cred_total * keep, digits);

  return jsonb_build_object(
    'fee', gross - (cred_total + case when p_plan and plan_ok then plan_total else 0 end),
    'methods', v_methods, 'method', v_method, 'currency', v_cur, 'destination', v_dest,
    'credits_available', m.credits, 'credits', cred_taken, 'credits_amount', cred_total, 'credit_lines', cred_lines,
    'plan', case when plan_ok then jsonb_build_object('name', pl.name, 'amount', plan_total, 'used_pct', round(frac * 100, 1), 'months_ahead', plan_months) end,
    'plan_orders', to_jsonb(plan_orders),
    'total', cred_total + case when p_plan and plan_ok then plan_total else 0 end);
end $$;
revoke all on function private.refund_calc(uuid, int, boolean, text) from public, anon, authenticated;

create or replace function public.refund_quote(p_credits int, p_plan boolean, p_method text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from public.merchants where owner_id = auth.uid();
  if v_id is null or not private.owns_merchant(v_id) then raise exception 'Sin permiso'; end if;
  return private.refund_calc(v_id, p_credits, p_plan, p_method) - 'credit_lines' - 'plan_orders' - 'destination' - 'fee';
end $$;
revoke all on function public.refund_quote(int, boolean, text) from public, anon;
grant execute on function public.refund_quote(int, boolean, text) to authenticated;

-- Los avisos de reembolso van a la campanita y, si hay chat cargado, siempre a Telegram.
create or replace function private.notify_refund(p_user uuid, p_kind text, p_body text) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.app_notifications (user_id, kind, body) values (p_user, p_kind, p_body);
  if exists (select 1 from public.notification_prefs where user_id = p_user and telegram_chat_id is not null) then
    insert into public.notifications (user_id, kind, body) values (p_user, p_kind, p_body);
  end if;
end $$;
revoke all on function private.notify_refund(uuid, text, text) from public, anon, authenticated;

create or replace function private.fmt_money(p_amount numeric, p_cur text) returns text language sql immutable set search_path = '' as $$
  select case when p_cur = 'USD' then 'US$ ' || replace(to_char(p_amount, 'FM999999990.00'), '.', ',')
    else 'Gs. ' || replace(to_char(p_amount, 'FM999,999,999,990'), ',', '.') end
$$;

create or replace function public.request_refund(p_credits int, p_plan boolean, p_method text, p_expected numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype; c jsonb; f public.refunds%rowtype; line jsonb; v_plan boolean; v_credits int; v_dest text; r record;
begin
  select * into m from public.merchants where owner_id = auth.uid() for update;
  if not found or not private.owns_merchant(m.id) then raise exception 'Sin permiso'; end if;
  if m.account_status <> 'active' then raise exception 'refund_unavailable'; end if;
  c := private.refund_calc(m.id, p_credits, p_plan, p_method);
  if c ->> 'method' is distinct from p_method then raise exception 'refund_method'; end if;
  v_plan := coalesce(p_plan, false) and c -> 'plan' <> 'null'::jsonb;
  v_credits := (c ->> 'credits')::int;
  if (c ->> 'total')::numeric <= 0 then raise exception 'refund_empty'; end if;
  if (c ->> 'total')::numeric <> p_expected then raise exception 'refund_changed'; end if;

  insert into public.refunds (merchant_id, method, destination, amount, currency, credits, credits_amount, plan_name, plan_amount, plan_used_pct, fee)
  values (m.id, p_method, c -> 'destination', (c ->> 'total')::numeric, c ->> 'currency', v_credits, (c ->> 'credits_amount')::numeric,
    case when v_plan then c -> 'plan' ->> 'name' end, case when v_plan then (c -> 'plan' ->> 'amount')::numeric else 0 end,
    case when v_plan then (c -> 'plan' ->> 'used_pct')::numeric end, (c ->> 'fee')::numeric)
  returning * into f;

  for line in select * from jsonb_array_elements(c -> 'credit_lines') loop
    update public.orders set refunded_qty = refunded_qty + (line ->> 'qty')::int where id = (line ->> 'order')::uuid;
  end loop;
  if v_credits > 0 then update public.merchants set credits = credits - v_credits where id = m.id; end if;
  if v_plan then
    update public.orders set refund_id = f.id where id in (select value::uuid from jsonb_array_elements_text(c -> 'plan_orders'));
    update public.merchants set plan_expires_at = now(), account_status = 'paused', next_plan_id = null, next_plan_from = null where id = m.id;
  end if;

  v_dest := case when p_method = 'binance' then 'Binance Pay ' || (f.destination ->> 'pay_id')
    else 'Solar Banco ' || (f.destination ->> 'number') || ' · ' || (f.destination ->> 'holder') || coalesce(' · CI ' || nullif(f.destination ->> 'document', ''), '') end;
  for r in select id from public.profiles where is_admin loop
    perform private.notify_refund(r.id, 'admin_refund', 'Pedido de reembolso N.º ' || f.number || E'\n' || coalesce(nullif(m.trade_name, ''), 'Comercio') || ' · ' || private.fmt_money(f.amount, f.currency)
      || case when v_plan then E'\nPlan ' || f.plan_name || ': ' || private.fmt_money(f.plan_amount, f.currency) else '' end
      || case when v_credits > 0 then E'\n' || v_credits || ' créditos: ' || private.fmt_money(f.credits_amount, f.currency) else '' end
      || E'\nTu gestión: ' || private.fmt_money(f.fee, f.currency)
      || E'\nEnviar a: ' || v_dest);
  end loop;
  perform private.notify_refund(m.owner_id, 'refund_status', 'Recibimos tu pedido de reembolso de ' || private.fmt_money(f.amount, f.currency) || '. Te avisamos cuando enviemos el dinero.');
  return jsonb_build_object('number', f.number, 'plan', v_plan);
end $$;
revoke all on function public.request_refund(int, boolean, text, numeric) from public, anon;
grant execute on function public.request_refund(int, boolean, text, numeric) to authenticated;

create or replace function public.refund_mark_paid(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare f public.refunds%rowtype; m public.merchants%rowtype;
begin
  if not private.is_admin() then raise exception 'Sin permiso'; end if;
  update public.refunds set status = 'paid', paid_at = now() where id = p_id and status = 'pending' returning * into f;
  if not found then raise exception 'refund_closed'; end if;
  select * into m from public.merchants where id = f.merchant_id;
  perform private.notify_refund(m.owner_id, 'refund_status', 'Enviamos tu reembolso de ' || private.fmt_money(f.amount, f.currency) || case when f.method = 'binance' then ' a tu Binance Pay.' else ' a tu cuenta de Solar Banco.' end);
end $$;
revoke all on function public.refund_mark_paid(uuid) from public, anon;
grant execute on function public.refund_mark_paid(uuid) to authenticated;

-- Usuarios con su cuenta, comercios y consumo (solo administración).
create or replace function public.admin_users() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Sin permiso'; end if;
  return (select coalesce(jsonb_agg(row_to_json(x) order by x.created_at desc), '[]'::jsonb) from (
    select pr.id, pr.full_name as name, u.email, pr.phone, pr.is_admin, u.created_at,
      m.id as merchant_id, m.trade_name, m.ruc, m.category, m.city, m.website, m.commerce_code, m.account_status, m.plan_id, m.plan_expires_at, m.credits,
      (m.is_platform or pr.is_admin) as exempt,
      private.usage_this_month(m.id, 'transfer') as transfer, private.usage_this_month(m.id, 'binance') as binance,
      (select period_to from private.usage_period(m.id)) as period_to,
      (select coalesce(sum((so.metadata ->> 'size')::bigint), 0) from storage.objects so where so.bucket_id = 'receipts' and so.name like m.id::text || '/%') as storage_bytes,
      (select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'commerce_code', s.commerce_code, 'website', s.website, 'active', s.active) order by s.created_at), '[]'::jsonb) from public.stores s where s.merchant_id = m.id) as stores
    from public.profiles pr
    join auth.users u on u.id = pr.id
    left join public.merchants m on m.owner_id = pr.id
  ) x);
end $$;
revoke all on function public.admin_users() from public, anon;
grant execute on function public.admin_users() to authenticated;
