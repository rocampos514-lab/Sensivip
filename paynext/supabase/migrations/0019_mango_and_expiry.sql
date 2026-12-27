-- 1) Billetera Mango muestra en su comprobante una cuenta distinta a la del aviso del banco:
--    en esas entidades no se compara la cuenta de origen y el nombre del pagador pasa a ser obligatorio.
-- 2) Nombres: el banco a veces omite un apellido ("RICHARD OCAMPOS"); basta con que el nombre más corto,
--    de al menos dos palabras, esté completo dentro del otro.
-- 3) Vencimiento de las órdenes por defecto: 15 minutos.
alter table public.bank_entities add column if not exists match_account boolean not null default true;
update public.bank_entities set match_account = false where name = 'Billetera Mango';

create or replace function private.names_match(buyer text, bank text) returns boolean language plpgsql immutable set search_path = '' as $$
declare a text[]; b text[]; common int; short int;
begin
  a := array(select distinct w from unnest(regexp_split_to_array(private.norm(buyer), '[^a-z0-9]+')) w where w <> '');
  b := array(select distinct w from unnest(regexp_split_to_array(private.norm(bank), '[^a-z0-9]+')) w where w <> '');
  short := least(cardinality(a), cardinality(b));
  if short = 0 then return false; end if;
  -- Un nombre de una sola palabra solo vale si el otro es idéntico.
  if short = 1 and cardinality(a) <> cardinality(b) then return false; end if;
  select count(*) into common from unnest(a) w where w = any (b);
  return common = short;
end $$;

create or replace function private.mismatch(o public.orders, n public.bank_notices) returns text language plpgsql stable set search_path = '' as $$
declare e public.bank_entities%rowtype; m public.merchants%rowtype;
begin
  select * into m from public.merchants where id = o.merchant_id;
  select * into e from public.bank_entities where id = o.entity_id;
  if o.status = 'expired' or n.received_at > o.expires_at then return 'El pago llegó después del vencimiento de la orden'; end if;
  if e.id is null or private.norm(e.email_name) <> private.norm(n.entity_name) then return 'La entidad del aviso no coincide con la elegida por el comprador'; end if;
  if e.match_account then
    if not private.account_matches(n.payer_account, o.payer_identifier) then return 'La cuenta de origen no coincide con la del comprobante'; end if;
    if m.require_name and private.norm(o.customer_name) <> '' and not private.names_match(o.customer_name, n.payer_name) then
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

alter table public.merchants alter column order_expiry_min set default 15;
update public.merchants set order_expiry_min = 15 where order_expiry_min = 8;
