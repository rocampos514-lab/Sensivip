-- Para transferir por SIP hace falta la cédula del titular además del número de cuenta.
alter table public.bank_accounts add column if not exists document text not null default '' check (document ~ '^[0-9]{0,12}$');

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
    'receiving', case when o.method = 'transfer' and b.id is not null then jsonb_build_object('bank', b.bank, 'holder', b.holder, 'type', b.account_type, 'number', b.number, 'document', b.document) else null end,
    'entities', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'icon', e.icon_path, 'kind', e.payer_id_kind) order by e.sort, e.name), '[]'::jsonb) from public.bank_entities e where e.active)
  );
end $$;
