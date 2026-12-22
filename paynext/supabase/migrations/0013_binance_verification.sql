-- Verificación de Binance Pay: cada transacción de Binance se puede usar una sola vez.

create table public.binance_transactions (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  transaction_id text not null check (transaction_id ~ '^[A-Za-z0-9_-]{6,64}$'),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  amount numeric(18,8) not null,
  currency text not null,
  tx_time timestamptz not null,
  created_at timestamptz not null default now(),
  unique (merchant_id, transaction_id)
);
alter table public.binance_transactions enable row level security;
create policy binance_tx_select on public.binance_transactions for select to authenticated using (private.owns_merchant(merchant_id) or private.is_admin());
revoke all on public.binance_transactions from anon, authenticated;
grant select (id, merchant_id, transaction_id, order_id, amount, currency, tx_time, created_at) on public.binance_transactions to authenticated;

-- Reserva un intento de verificación (máximo 6 por orden). Devuelve los datos de la orden, o null si no corresponde.
create or replace function public.engine_binance_attempt(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype;
begin
  update public.orders set receipt_attempts = receipt_attempts + 1
    where public_token = p_token and method = 'binance' and status in ('pending', 'expired')
      and expires_at > now() - interval '1 hour' and receipt_attempts < 6
    returning * into o;
  if not found then
    if exists (select 1 from public.orders where public_token = p_token and method = 'binance' and receipt_attempts >= 6 and status in ('pending', 'expired')) then
      return jsonb_build_object('error', 'too_many_attempts');
    end if;
    return jsonb_build_object('error', 'order_closed');
  end if;
  return jsonb_build_object('order_id', o.id, 'merchant_id', o.merchant_id, 'amount', o.amount, 'currency', o.currency, 'created_at', o.created_at);
end $$;

-- Aprueba la orden con una transacción de Binance, de forma atómica. Una transacción no se reutiliza.
create or replace function public.engine_binance_approve(p_token text, p_tx_id text, p_tx_time timestamptz, p_amount numeric, p_currency text, p_payer text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where public_token = p_token and method = 'binance' for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.status = 'verified' then return 'already'; end if;
  if o.status not in ('pending', 'expired') then raise exception 'order_closed'; end if;
  begin
    insert into public.binance_transactions (merchant_id, transaction_id, order_id, amount, currency, tx_time)
    values (o.merchant_id, p_tx_id, o.id, p_amount, p_currency, p_tx_time);
  exception when unique_violation then
    raise exception 'binance_used';
  end;
  update public.orders set status = 'verified', verified_at = now(), detected_at = p_tx_time, from_bank = 'Binance Pay',
    reference = p_tx_id, review_reason = null, customer_name = case when customer_name = '' then left(coalesce(p_payer, ''), 80) else customer_name end
    where id = o.id;
  insert into public.usage_events (merchant_id, order_id, method) values (o.merchant_id, o.id, 'binance') on conflict (order_id) do nothing;
  return 'verified';
end $$;

revoke all on function public.engine_binance_attempt(text), public.engine_binance_approve(text, text, timestamptz, numeric, text, text) from public, anon, authenticated;
grant execute on function public.engine_binance_attempt(text), public.engine_binance_approve(text, text, timestamptz, numeric, text, text) to service_role;

-- Lo que ve el comprador: ahora también el Pay ID cuando la orden es de Binance.
create or replace function public.engine_order_view(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders%rowtype; m public.merchants%rowtype; b public.bank_accounts%rowtype; bn public.binance_accounts%rowtype;
begin
  select * into o from public.orders where public_token = p_token;
  if not found then return null; end if;
  select * into m from public.merchants where id = o.merchant_id;
  select * into b from public.bank_accounts where merchant_id = o.merchant_id and bank = 'Solar Banco' and active order by created_at limit 1;
  select * into bn from public.binance_accounts where merchant_id = o.merchant_id;
  return jsonb_build_object(
    'number', o.number, 'status', o.status, 'amount', o.amount, 'currency', o.currency, 'method', o.method,
    'expires_at', o.expires_at, 'review_reason', null, 'product_name', o.product_name,
    'merchant', jsonb_build_object('name', m.trade_name, 'logo', m.logo_path),
    'receiving', case
      when o.method = 'transfer' and b.id is not null then jsonb_build_object('bank', b.bank, 'holder', b.holder, 'type', b.account_type, 'number', b.number, 'document', b.document)
      when o.method = 'binance' and bn.id is not null then jsonb_build_object('pay_id', bn.pay_id, 'nickname', bn.nickname)
      else null end,
    'entities', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'icon', e.icon_path, 'kind', e.payer_id_kind) order by e.sort, e.name), '[]'::jsonb) from public.bank_entities e where e.active)
  );
end $$;
