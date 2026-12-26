-- La lectura del comprobante puede equivocarse en una letra de un apellido. Si la cuenta de origen coincide
-- completa (no solo los últimos dígitos), se admite esa única diferencia. Lo demás sigue igual.

-- Dos palabras que difieren en una sola letra: cambiada, agregada o faltante.
create or replace function private.one_letter_apart(a text, b text) returns boolean language plpgsql immutable set search_path = '' as $$
declare i int := 1; s text := a; l text := b;
begin
  if a = b or abs(length(a) - length(b)) > 1 then return false; end if;
  if length(a) > length(b) then s := b; l := a; end if;
  while i <= length(s) and substr(s, i, 1) = substr(l, i, 1) loop i := i + 1; end loop;
  if length(s) = length(l) then return substr(s, i + 1) = substr(l, i + 1); end if;
  return substr(s, i) = substr(l, i + 1);
end $$;

-- Como names_match, pero una sola palabra (de 4 letras o más) puede diferir en una letra.
create or replace function private.names_close(buyer text, bank text) returns boolean language plpgsql immutable set search_path = '' as $$
declare a text[]; b text[]; only_a text[]; only_b text[]; t text[];
begin
  a := array(select distinct w from unnest(regexp_split_to_array(private.norm(buyer), '[^a-z0-9]+')) w where w <> '');
  b := array(select distinct w from unnest(regexp_split_to_array(private.norm(bank), '[^a-z0-9]+')) w where w <> '');
  if cardinality(a) > cardinality(b) then t := a; a := b; b := t; end if;
  if cardinality(a) < 2 then return false; end if;
  only_a := array(select w from unnest(a) w where not w = any (b));
  only_b := array(select w from unnest(b) w where not w = any (a));
  if cardinality(only_a) <> 1 or length(only_a[1]) < 4 then return false; end if;
  return exists (select 1 from unnest(only_b) w where private.one_letter_apart(only_a[1], w));
end $$;

-- La cuenta del comprobante se vio entera (sin ocultos) y es la misma del aviso.
create or replace function private.same_account(acct text, pat text) returns boolean language sql immutable set search_path = '' as $$
  select position('*' in coalesce(pat, '')) = 0 and length(ltrim(private.digits(pat), '0')) >= 6
     and ltrim(private.digits(acct), '0') = ltrim(private.digits(pat), '0')
$$;

create or replace function private.mismatch(o public.orders, n public.bank_notices) returns text language plpgsql stable set search_path = '' as $$
declare e public.bank_entities%rowtype; m public.merchants%rowtype;
begin
  select * into m from public.merchants where id = o.merchant_id;
  select * into e from public.bank_entities where id = o.entity_id;
  if o.status = 'expired' or n.received_at > o.expires_at then return 'El pago llegó después del vencimiento de la orden'; end if;
  if e.id is null or private.norm(e.email_name) <> private.norm(n.entity_name) then return 'La entidad del aviso no coincide con la elegida por el comprador'; end if;
  if e.match_account then
    if not private.account_matches(n.payer_account, o.payer_identifier) then return 'La cuenta de origen no coincide con la del comprobante'; end if;
    if (m.require_name or e.payer_id_kind = 'phone_last4') and private.norm(o.customer_name) <> '' and not private.names_match(o.customer_name, n.payer_name)
        and not (private.same_account(n.payer_account, o.payer_identifier) and private.names_close(o.customer_name, n.payer_name)) then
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
