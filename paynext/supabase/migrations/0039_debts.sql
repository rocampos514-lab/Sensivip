-- Deudas por comercio: el comercio anota el correo y el monto que le deben. Cuando un pago de ese correo
-- alcanza la deuda, se toma como cobro de la deuda: la orden queda rechazada (no se entrega nada),
-- el webhook envía order.rejected y el comprador se entera recién después de pagar.
-- Se puede ejecutar más de una vez.

alter table public.merchants add column if not exists whatsapp text not null default '' check (whatsapp ~ '^([0-9]{8,15})?$');
alter table public.stores add column if not exists whatsapp text not null default '' check (whatsapp ~ '^([0-9]{8,15})?$');
grant update (whatsapp) on public.merchants to authenticated;
grant update (whatsapp) on public.stores to authenticated;

create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  store_id uuid references public.stores(id),
  email text not null check (email = lower(btrim(email)) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  amount numeric(18,2) not null check (amount > 0),
  amount_usd numeric(18,2) check (amount_usd > 0),
  note text not null default '' check (length(note) <= 200),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  paid_order_id uuid references public.orders(id) on delete set null,
  paid_amount numeric(18,2),
  paid_currency text
);
create unique index if not exists debts_open on public.debts (merchant_id, coalesce(store_id, '00000000-0000-0000-0000-000000000000'::uuid), email) where paid_at is null;

alter table public.debts enable row level security;
drop policy if exists debts_select on public.debts;
create policy debts_select on public.debts for select to authenticated using (private.owns_merchant(merchant_id));
drop policy if exists debts_insert on public.debts;
create policy debts_insert on public.debts for insert to authenticated with check (private.owns_merchant(merchant_id));
drop policy if exists debts_update on public.debts;
create policy debts_update on public.debts for update to authenticated using (private.owns_merchant(merchant_id) and paid_at is null) with check (private.owns_merchant(merchant_id));
drop policy if exists debts_delete on public.debts;
create policy debts_delete on public.debts for delete to authenticated using (private.owns_merchant(merchant_id) and paid_at is null);
revoke all on public.debts from anon, authenticated;
grant select, delete on public.debts to authenticated;
grant insert (merchant_id, store_id, email, amount, amount_usd, note) on public.debts to authenticated;
grant update (amount, amount_usd, note) on public.debts to authenticated;
grant all on public.debts to service_role;

drop trigger if exists debts_store on public.debts;
create trigger debts_store before insert or update on public.debts for each row execute function private.trg_store_ref();

-- Lo que se descontó de la orden para cubrir la deuda.
alter table public.orders add column if not exists debt_amount numeric(18,2);

-- Corre antes que orders_fulfill (orden alfabético): la orden deja de estar verificada y no se entrega nada.
create or replace function private.trg_order_debt() returns trigger language plpgsql security definer set search_path = '' as $$
declare d public.debts%rowtype; owed numeric;
begin
  if new.status <> 'verified' or old.status = 'verified' or new.plan_id is not null or new.credit_qty is not null
     or btrim(coalesce(new.customer_email, '')) = '' then return new; end if;
  select * into d from public.debts where merchant_id = new.merchant_id and store_id is not distinct from new.store_id
    and email = lower(btrim(new.customer_email)) and paid_at is null for update;
  if not found then return new; end if;
  owed := case when new.currency = 'USD' then d.amount_usd else d.amount end;
  if owed is null or new.amount < owed then return new; end if;
  update public.debts set paid_at = now(), paid_order_id = new.id, paid_amount = new.amount, paid_currency = new.currency where id = d.id;
  new.status := 'rejected';
  new.debt_amount := owed;
  new.reject_reason := 'Pago aplicado a una deuda de ' || case when new.currency = 'USD'
    then 'US$ ' || translate(to_char(owed, 'FM999,999,990.00'), ',.', '.,') else private.fmt_pyg(owed) end;
  return new;
end $$;
drop trigger if exists orders_debt on public.orders;
create trigger orders_debt before update of status on public.orders for each row execute function private.trg_order_debt();

create or replace function private.order_payload(o public.orders) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'order_id', 'ord_' || o.number, 'status', o.status, 'reference', nullif(o.merchant_reference, ''),
    'commerce_id', coalesce((select s.commerce_code from public.stores s where s.id = o.store_id), (select m.commerce_code from public.merchants m where m.id = o.merchant_id))::text,
    'amount', o.amount, 'currency', o.currency,
    'payment', case when o.status in ('verified', 'review') then jsonb_build_object('method', o.method, 'bank_reference', nullif(o.reference, ''), 'verified_at', o.verified_at) end)
    || case when o.debt_amount is not null then jsonb_build_object('reason', 'debt') else '{}'::jsonb end
$$;

create or replace function private.trg_order_notify() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_kind text; v_body text; v_debt boolean;
begin
  if new.status is not distinct from old.status or new.status not in ('verified', 'review', 'rejected') then return new; end if;
  select owner_id into v_owner from public.merchants where id = new.merchant_id;
  v_debt := new.status = 'rejected' and new.debt_amount is not null;
  v_kind := case when v_debt or new.status = 'verified' then 'payment_verified' when new.status = 'review' then 'payment_review' else 'payment_rejected' end;
  v_body := case when v_debt then '💰 Deuda cobrada, no entregar el pedido' when new.status = 'verified' then '✅ Pago verificado'
      when new.status = 'review' then '⚠️ Pago en revisión' else '❌ Pago rechazado' end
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
  if v_debt then
    v_body := v_body || E'\n' || new.reject_reason;
    if new.amount > new.debt_amount then
      v_body := v_body || E'\nPagó de más: ' || case when new.currency = 'USD'
        then 'US$ ' || translate(to_char(new.amount - new.debt_amount, 'FM999,999,990.00'), ',.', '.,') else private.fmt_pyg(new.amount - new.debt_amount) end;
    end if;
  end if;
  perform private.notify_payment(v_owner, v_kind, v_body, new.receipt_path);
  return new;
end $$;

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
    'merchant', jsonb_build_object('name', coalesce(s.name, m.trade_name), 'logo', case when s.id is null then m.logo_path else s.logo_path end,
      'website', case when s.id is null then m.website else s.website end),
    -- La deuda solo se informa cuando el pago ya se verificó.
    'debt', case when o.debt_amount is not null then jsonb_build_object('amount', o.debt_amount, 'whatsapp', case when s.id is null then m.whatsapp else s.whatsapp end) end,
    'receiving', case
      when o.method = 'transfer' and b.id is not null then jsonb_build_object('bank', b.bank, 'holder', b.holder, 'type', b.account_type, 'number', b.number, 'document', b.document)
      when o.method = 'binance' and bn.id is not null then jsonb_build_object('pay_id', bn.pay_id, 'nickname', bn.nickname)
      else null end,
    'entities', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'icon', e.icon_path, 'kind', e.payer_id_kind) order by e.sort, e.name), '[]'::jsonb) from public.bank_entities e where e.active)
  );
end $$;
