-- Variantes de producto, cantidad elegida por el comprador y entrega de varias licencias por orden.
alter table public.products
  add column if not exists variants jsonb not null default '[]'::jsonb check (jsonb_typeof(variants) = 'array' and jsonb_array_length(variants) <= 30),
  add column if not exists ask_quantity boolean not null default false;

-- Cada licencia pertenece a una variante ('' = producto sin variantes).
alter table public.product_licenses add column if not exists variant text not null default '';

create or replace function private.trg_order_fulfill() returns trigger language plpgsql security definer set search_path = '' as $$
declare codes text[]; ids uuid[];
begin
  if new.status <> 'verified' or old.status = 'verified' then return new; end if;
  if new.product_id is not null then
    update public.products set stock = greatest(stock - new.qty, 0) where id = new.product_id and stock is not null;
  end if;
  if new.delivery->>'type' = 'license' and new.delivery->>'license' is null then
    select array_agg(k.id), array_agg(k.code) into ids, codes from (
      select id, code from public.product_licenses
      where product_id = new.product_id and order_id is null and variant = coalesce(new.delivery->>'variant_id', '')
      order by created_at, id limit new.qty for update skip locked) k;
    if ids is not null then
      update public.product_licenses set order_id = new.id, assigned_at = now() where id = any (ids);
      new.delivery := new.delivery || jsonb_build_object('license', array_to_string(codes, E'\n'));
    end if;
    if coalesce(cardinality(ids), 0) < new.qty then
      new.delivery := new.delivery || jsonb_build_object('pending', true);
    end if;
  end if;
  return new;
end $$;
