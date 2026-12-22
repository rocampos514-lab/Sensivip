-- Avisos de hasta 2 horas antes de crear la orden pueden aplicarse (el comprador a veces transfiere antes de abrir el checkout).
-- Vencimiento del checkout: 8 minutos.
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


alter table public.merchants alter column order_expiry_min set default 8;
update public.merchants set order_expiry_min = 8;

-- Íconos de la plataforma para el checkout (los gestiona el administrador).
create table if not exists public.platform_icons (
  key text primary key check (key in ('transfer', 'binance', 'solar')),
  icon_path text,
  updated_at timestamptz not null default now()
);
alter table public.platform_icons enable row level security;
drop policy if exists platform_icons_read on public.platform_icons;
create policy platform_icons_read on public.platform_icons for select to anon, authenticated using (true);
drop policy if exists platform_icons_admin on public.platform_icons;
create policy platform_icons_admin on public.platform_icons for all to authenticated using (private.is_admin()) with check (private.is_admin());
grant select on public.platform_icons to anon, authenticated;
grant insert, update, delete on public.platform_icons to authenticated;

-- Origen de la orden: un enlace de pago o la API del comercio (las creadas por API deben guardar 'api').
alter table public.orders add column if not exists origin text not null default 'link' check (origin in ('link', 'api'));
