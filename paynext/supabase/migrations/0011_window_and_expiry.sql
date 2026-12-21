-- Avisos de hasta 2 horas antes de crear la orden pueden aplicarse (el comprador a veces transfiere antes de abrir el checkout).
-- Vencimiento del checkout: 5 minutos desde que se abre el enlace.
create or replace function private.settle(p_merchant uuid, p_order uuid, p_notice uuid) returns text language plpgsql set search_path = '' as $$
declare m public.merchants%rowtype; o public.orders%rowtype; n public.bank_notices%rowtype;
  full_o uuid[] := '{}'; full_n uuid[] := '{}'; near_o uuid[] := '{}'; near_n uuid[] := '{}'; near_r text[] := '{}';
  rec record; r text;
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
      and nt.received_at <= coalesce(ord.expires_at, now()) + interval '1 day'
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


alter table public.merchants alter column order_expiry_min set default 5;
update public.merchants set order_expiry_min = 5;
