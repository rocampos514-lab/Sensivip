-- Tigo Money: el comprobante no muestra cuenta ni nombre. El comprador escribe su teléfono y su nombre,
-- y ambos tienen que coincidir con el aviso de Solar (el teléfono viene en el campo de la cuenta de origen).
update public.bank_entities set payer_id_kind = 'phone_last4' where email_name = 'TIGO MONEY';

create or replace function private.mismatch(o public.orders, n public.bank_notices) returns text language plpgsql stable set search_path = '' as $$
declare e public.bank_entities%rowtype; m public.merchants%rowtype;
begin
  select * into m from public.merchants where id = o.merchant_id;
  select * into e from public.bank_entities where id = o.entity_id;
  if o.status = 'expired' or n.received_at > o.expires_at then return 'El pago llegó después del vencimiento de la orden'; end if;
  if e.id is null or private.norm(e.email_name) <> private.norm(n.entity_name) then return 'La entidad del aviso no coincide con la elegida por el comprador'; end if;
  if e.match_account then
    if not private.account_matches(n.payer_account, o.payer_identifier) then return 'La cuenta de origen no coincide con la del comprobante'; end if;
    if (m.require_name or e.payer_id_kind = 'phone_last4') and private.norm(o.customer_name) <> '' and not private.names_match(o.customer_name, n.payer_name) then
      return 'El nombre del pagador no coincide';
    end if;
  elsif not private.names_match(o.customer_name, n.payer_name) then
    return 'El nombre del pagador no coincide';
  end if;
  if not exists (select 1 from public.bank_accounts b where b.merchant_id = o.merchant_id and b.bank = 'Solar Banco'
      and (private.digits(b.number) = private.digits(n.credit_account) or (length(private.digits(n.credit_account)) between 1 and 8 and private.digits(b.number) like '%' || private.digits(n.credit_account)))) then
    return 'La cuenta acreditada no es la del comercio';
  end if;
  return null;
end $$;

