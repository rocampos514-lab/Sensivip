-- Varias órdenes iguales del mismo comprador ya no quedan en revisión: un aviso aprueba una sola, la última.
create or replace function private.settle(p_merchant uuid, p_order uuid, p_notice uuid) returns text language plpgsql set search_path = '' as $$
declare m public.merchants%rowtype; o public.orders%rowtype; n public.bank_notices%rowtype;
  full_o uuid[] := '{}'; full_n uuid[] := '{}'; near_o uuid[] := '{}'; near_n uuid[] := '{}'; near_r text[] := '{}';
  rec record; r text; buyers int; best int;
begin
  select * into m from public.merchants where id = p_merchant;
  for rec in
    select ord.id as oid, nt.id as nid
    from public.orders ord join public.bank_notices nt on nt.merchant_id = ord.merchant_id
    where ord.merchant_id = p_merchant and ord.method = 'transfer' and ord.payer_submitted_at is not null
      and ord.status in ('pending', 'expired') and nt.status in ('unmatched', 'review')
      and abs(ord.amount - nt.amount) <= m.tolerance_pyg
      and (p_order is null or ord.id = p_order) and (p_notice is null or nt.id = p_notice)
      and nt.received_at >= ord.created_at - interval '2 hours'
      and nt.received_at <= coalesce(ord.expires_at, now()) + interval '30 minutes'
    order by ord.created_at
  loop
    select * into o from public.orders where id = rec.oid;
    select * into n from public.bank_notices where id = rec.nid;
    r := private.mismatch(o, n);
    if r is null then
      full_o := full_o || rec.oid; full_n := full_n || rec.nid;
    else
      near_o := near_o || rec.oid; near_n := near_n || rec.nid; near_r := near_r || r;
    end if;
  end loop;

  -- Un comprador que repite la orden antes de que llegue el aviso no debe frenar su pago:
  -- si todas las coincidencias son suyas, se aprueba solo la última que envió.
  if cardinality(full_o) > 1 then
    select count(distinct row(lower(btrim(coalesce(c.customer_email, ''))), private.norm(c.customer_name), c.payer_identifier, c.entity_id, c.store_id, c.plan_id, c.payer_merchant_id, c.credit_qty)::text)
      into buyers from public.orders c where c.id = any (full_o);
    if buyers = 1 then
      select k.i into best from generate_subscripts(full_o, 1) k(i)
        join public.orders c on c.id = full_o[k.i]
        join public.bank_notices b on b.id = full_n[k.i]
        order by c.payer_submitted_at desc, c.created_at desc, b.received_at limit 1;
      full_o := array[full_o[best]]; full_n := array[full_n[best]];
    end if;
  end if;

  if cardinality(full_o) = 1 then
    if private.approve(full_o[1], full_n[1]) then return 'verified'; end if;
    return 'pending';
  elsif cardinality(full_o) > 1 then
    update public.bank_notices set status = 'ambiguous', detail = 'Coincide con más de una orden' where id = any (full_n) and status = 'unmatched';
    update public.orders set status = 'review', review_reason = 'Más de una orden coincide con el mismo aviso' where id = any (full_o) and status = 'pending';
    return 'ambiguous';
  elsif cardinality(near_o) = 1 then
    update public.orders set status = 'review', review_reason = near_r[1] where id = near_o[1] and status in ('pending', 'expired');
    update public.bank_notices set status = 'review', order_id = near_o[1], detail = near_r[1] where id = near_n[1] and status = 'unmatched';
    return 'review';
  end if;
  return 'pending';
end $$;
