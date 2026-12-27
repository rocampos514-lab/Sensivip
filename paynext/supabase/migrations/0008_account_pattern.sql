-- Cada banco enmascara distinto la cuenta de origen en su comprobante: Familiar muestra los últimos 2 dígitos,
-- EKO los primeros, Tu Financiera los últimos 3, otros la cuenta completa. El comprador ya no la tipea:
-- se guarda el patrón visible (dígitos y '*' por cada tramo oculto) y se compara contra la cuenta completa del aviso de Solar.

create or replace function private.account_matches(acct text, pat text) returns boolean language plpgsql immutable set search_path = '' as $$
declare a text := private.digits(acct); p text := regexp_replace(regexp_replace(coalesce(pat, ''), '[^0-9*]', '', 'g'), '\*+', '*', 'g');
begin
  if length(regexp_replace(p, '\D', '', 'g')) < 2 or a = '' then return false; end if;
  -- El aviso trae la cuenta con ceros a la izquierda; el banco puede mostrarla con o sin ellos.
  return a like replace(p, '*', '%')
      or ltrim(a, '0') like replace(ltrim(p, '0'), '*', '%')
      or a like replace(ltrim(p, '0'), '*', '%');
end $$;

create or replace function private.mismatch(o public.orders, n public.bank_notices) returns text language plpgsql stable set search_path = '' as $$
declare e public.bank_entities%rowtype; m public.merchants%rowtype;
begin
  select * into m from public.merchants where id = o.merchant_id;
  select * into e from public.bank_entities where id = o.entity_id;
  if o.status = 'expired' or n.received_at > o.expires_at then return 'El pago llegó después del vencimiento de la orden'; end if;
  if e.id is null or private.norm(e.email_name) <> private.norm(n.entity_name) then return 'La entidad del aviso no coincide con la elegida por el comprador'; end if;
  if not private.account_matches(n.payer_account, o.payer_identifier) then return 'La cuenta de origen no coincide con la del comprobante'; end if;
  if m.require_name and private.norm(o.customer_name) <> '' and not private.names_match(o.customer_name, n.payer_name) then
    return 'El nombre del pagador no coincide';
  end if;
  if not exists (select 1 from public.bank_accounts b where b.merchant_id = o.merchant_id and b.bank = 'Solar Banco'
      and (private.digits(b.number) = private.digits(n.credit_account) or (length(private.digits(n.credit_account)) between 1 and 8 and private.digits(b.number) like '%' || private.digits(n.credit_account)))) then
    return 'La cuenta acreditada no es la del comercio';
  end if;
  return null;
end $$;

create or replace function public.engine_set_payer(p_token text, p_entity uuid, p_identifier text, p_name text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; e public.bank_entities%rowtype;
  ident text := regexp_replace(regexp_replace(coalesce(p_identifier, ''), '[^0-9*]', '', 'g'), '\*+', '*', 'g');
begin
  select * into o from public.orders where public_token = p_token for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.method <> 'transfer' then raise exception 'wrong_method'; end if;
  if o.status <> 'pending' then return o.status; end if;
  if o.expires_at < now() then update public.orders set status = 'expired' where id = o.id; return 'expired'; end if;
  select * into e from public.bank_entities where id = p_entity and active;
  if not found then raise exception 'invalid_entity'; end if;
  if length(regexp_replace(ident, '\D', '', 'g')) < 2 or length(ident) > 40 then raise exception 'invalid_identifier'; end if;
  update public.orders set entity_id = e.id, payer_identifier = ident, customer_name = case when btrim(coalesce(p_name, '')) <> '' then btrim(p_name) else customer_name end, payer_submitted_at = now() where id = o.id;
  perform private.settle(o.merchant_id, o.id, null);
  return (select status from public.orders where id = o.id);
end $$;
