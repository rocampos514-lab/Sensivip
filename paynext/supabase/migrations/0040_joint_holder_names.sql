-- Cuentas a nombre de dos personas: el comprobante imprime «Titular Uno Orden Titular Dos» (también «y/o», «o/»)
-- y el aviso del banco trae uno solo. Alcanza con que uno de los titulares, con nombre y apellido, coincida.
-- Además, aprobar a mano una orden reintentada consume el aviso que quedó en el intento anterior.
-- Se puede ejecutar más de una vez.

create or replace function private.holders(t text) returns text[] language sql immutable set search_path = '' as $$
  select array(select btrim(p) from unnest(regexp_split_to_array(private.norm(t),
    '\ma la orden( de)?\M|\morden( de)?\M|\my/o\M|\me/o\M|\mu/o\M|\mo/')) p where btrim(p) like '% %')
$$;

-- Comparación de un solo nombre (la de 0010).
create or replace function private.names_match_one(buyer text, bank text) returns boolean language plpgsql immutable set search_path = '' as $$
declare w text; bn text := btrim(regexp_replace(private.norm(buyer), '[^a-z0-9 ]+', ' ', 'g'));
  b text := ' ' || regexp_replace(btrim(regexp_replace(private.norm(bank), '[^a-z0-9 ]+', ' ', 'g')), '\s+', ' ', 'g') || ' ';
begin
  bn := regexp_replace(bn, '\s+', ' ', 'g');
  if bn = '' then return false; end if;
  foreach w in array string_to_array(bn, ' ') loop
    if position(' ' || w || ' ' in b) = 0 then return false; end if;
  end loop;
  return true;
end $$;

create or replace function private.names_match(buyer text, bank text) returns boolean language sql immutable set search_path = '' as $$
  select private.names_match_one(buyer, bank)
      or exists (select 1 from unnest(private.holders(buyer)) h where private.names_match_one(h, bank))
$$;

-- Como names_match, pero una sola palabra (de 4 letras o más) puede diferir en una letra (la de 0037).
create or replace function private.names_close_one(buyer text, bank text) returns boolean language plpgsql immutable set search_path = '' as $$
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

create or replace function private.names_close(buyer text, bank text) returns boolean language sql immutable set search_path = '' as $$
  select private.names_close_one(buyer, bank)
      or exists (select 1 from unnest(private.holders(buyer)) h where private.names_close_one(h, bank))
$$;

create or replace function public.resolve_order(p_order uuid, p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare n public.bank_notices%rowtype; o public.orders%rowtype; prev uuid;
begin
  if p_decision not in ('approve','reject') then raise exception 'Decisión inválida'; end if;
  update public.orders r set
    status = case p_decision when 'approve' then 'verified' else 'rejected' end,
    verified_at = case p_decision when 'approve' then now() else r.verified_at end,
    reject_reason = case p_decision when 'reject' then 'Rechazada manualmente' else r.reject_reason end
  where r.id = p_order and r.status = 'review' and private.owns_merchant(r.merchant_id);
  if not found then raise exception 'La orden no está disponible para revisión'; end if;
  if p_decision <> 'approve' then return; end if;
  select * into o from public.orders where id = p_order;

  select * into n from public.bank_notices where order_id = p_order and status = 'review' order by received_at limit 1;
  if found then
    update public.bank_notices set status = 'matched', detail = '' where order_id = p_order and status = 'review';
  else
    -- El mismo comprador repitió la orden: el aviso quedó en el intento anterior.
    select b.* into n from public.bank_notices b join public.orders p on p.id = b.order_id
      where b.status = 'review' and p.id <> o.id and p.merchant_id = o.merchant_id and p.status <> 'verified'
        and coalesce(o.customer_email, '') <> '' and lower(p.customer_email) = lower(o.customer_email)
        and p.amount = o.amount and p.entity_id = o.entity_id and p.payer_identifier = o.payer_identifier
        and b.received_at >= o.created_at - interval '2 hours'
      order by b.received_at limit 1;
    if not found then return; end if;
    prev := n.order_id;
    update public.bank_notices set status = 'matched', order_id = o.id, detail = '' where id = n.id;
    update public.orders set review_reason = 'El pago ya se usó en la orden ORD-' || o.number where id = prev and status = 'review';
  end if;
  update public.orders set reference = n.operation_number, from_bank = n.entity_name, detected_at = n.received_at
    where id = p_order and coalesce(reference, '') = '';
end $$;
revoke all on function public.resolve_order(uuid, text) from public, anon;
grant execute on function public.resolve_order(uuid, text) to authenticated;
