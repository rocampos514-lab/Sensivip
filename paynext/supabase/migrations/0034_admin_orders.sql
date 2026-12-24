-- Administración puede ver las órdenes de cada comercio (solo lectura), y el checkout conoce el sitio del comercio
-- para ofrecer "Regresar al comercio" cuando la orden no trae return_url.

drop policy if exists orders_admin_select on public.orders;
create policy orders_admin_select on public.orders for select to authenticated using (private.is_admin());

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
    'receiving', case
      when o.method = 'transfer' and b.id is not null then jsonb_build_object('bank', b.bank, 'holder', b.holder, 'type', b.account_type, 'number', b.number, 'document', b.document)
      when o.method = 'binance' and bn.id is not null then jsonb_build_object('pay_id', bn.pay_id, 'nickname', bn.nickname)
      else null end,
    'entities', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'icon', e.icon_path, 'kind', e.payer_id_kind) order by e.sort, e.name), '[]'::jsonb) from public.bank_entities e where e.active)
  );
end $$;
