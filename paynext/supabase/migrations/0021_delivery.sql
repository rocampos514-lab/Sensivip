-- Qué entrega cada producto y cada link de pago, y la entrega al verificarse el pago.
alter table public.products
  add column if not exists delivery_type text not null default 'none' check (delivery_type in ('none', 'link', 'license', 'digital', 'physical')),
  add column if not exists delivery_url text check (delivery_url is null or delivery_url ~ '^https://'),
  add column if not exists delivery_text text check (delivery_text is null or length(delivery_text) <= 4000);

alter table public.payment_links
  add column if not exists delivery text not null default 'none' check (delivery in ('none', 'product', 'url')),
  add column if not exists product_id uuid references public.products(id) on delete set null,
  add column if not exists redirect_url text check (redirect_url is null or redirect_url ~ '^https://');

alter table public.orders
  add column if not exists delivery jsonb,
  add column if not exists shipping jsonb;

create table if not exists public.product_licenses (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  code text not null check (length(code) between 1 and 500),
  order_id uuid references public.orders(id) on delete set null,
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  unique (product_id, code)
);
alter table public.product_licenses enable row level security;
drop policy if exists licenses_owner on public.product_licenses;
create policy licenses_owner on public.product_licenses for all to authenticated
  using (private.owns_merchant(merchant_id))
  with check (private.owns_merchant(merchant_id) and exists (select 1 from public.products p where p.id = product_id and p.merchant_id = product_licenses.merchant_id));
grant select, insert, delete on public.product_licenses to authenticated;
grant all on public.product_licenses to service_role;

-- Al crear la orden se copia lo que hay que entregar: editar el producto después no cambia órdenes ya abiertas.
create or replace function private.trg_order_delivery() returns trigger language plpgsql security definer set search_path = '' as $$
declare l public.payment_links%rowtype; p public.products%rowtype;
begin
  if new.link_id is null then return new; end if;
  select * into l from public.payment_links where id = new.link_id and merchant_id = new.merchant_id;
  if l.delivery = 'url' and l.redirect_url is not null then
    new.delivery := jsonb_build_object('type', 'redirect', 'url', l.redirect_url);
  elsif l.delivery = 'product' then
    select * into p from public.products where id = l.product_id and merchant_id = new.merchant_id;
    if found then
      new.product_id := p.id;
      if p.delivery_type <> 'none' then
        new.delivery := jsonb_strip_nulls(jsonb_build_object('type', p.delivery_type, 'name', p.name,
          'url', case when p.delivery_type = 'link' then p.delivery_url end,
          'text', case when p.delivery_type = 'digital' then p.delivery_text end));
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_delivery on public.orders;
create trigger orders_delivery before insert on public.orders for each row execute function private.trg_order_delivery();

-- Al verificarse el pago: se descuenta stock y se asigna una licencia (una sola vez, sin repetir entre compradores).
create or replace function private.trg_order_fulfill() returns trigger language plpgsql security definer set search_path = '' as $$
declare k public.product_licenses%rowtype;
begin
  if new.status <> 'verified' or old.status = 'verified' then return new; end if;
  if new.product_id is not null then
    update public.products set stock = greatest(stock - new.qty, 0) where id = new.product_id and stock is not null;
  end if;
  if new.delivery->>'type' = 'license' and new.delivery->>'license' is null then
    select * into k from public.product_licenses where product_id = new.product_id and order_id is null
      order by created_at, id limit 1 for update skip locked;
    if found then
      update public.product_licenses set order_id = new.id, assigned_at = now() where id = k.id;
      new.delivery := new.delivery || jsonb_build_object('license', k.code);
    else
      new.delivery := new.delivery || jsonb_build_object('pending', true);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_fulfill on public.orders;
create trigger orders_fulfill before update of status on public.orders for each row execute function private.trg_order_fulfill();
