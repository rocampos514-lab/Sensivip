-- IDs cortos y numéricos para la API: producto correlativo desde 100001 y variante de 6 dígitos.

alter table public.products add column if not exists code int generated always as identity (start with 100001);
create unique index if not exists products_code on public.products (code);

-- Las variantes ya cargadas pasan a un ID numérico, junto con sus licencias y órdenes.
do $$
declare p record; v jsonb; out jsonb; v_old text; v_new text;
begin
  for p in select id, variants from public.products where jsonb_array_length(variants) > 0 loop
    out := '[]'::jsonb;
    for v in select value from jsonb_array_elements(p.variants) loop
      v_old := v ->> 'id';
      if v_old !~ '^[0-9]{6}$' then
        loop
          v_new := (100000 + floor(random() * 900000))::int::text;
          exit when not exists (select 1 from jsonb_array_elements(p.variants || out) x where x ->> 'id' = v_new);
        end loop;
        update public.product_licenses set variant = v_new where product_id = p.id and variant = v_old;
        update public.orders set delivery = jsonb_set(delivery, '{variant_id}', to_jsonb(v_new))
          where product_id = p.id and delivery ->> 'variant_id' = v_old;
        v := jsonb_set(v, '{id}', to_jsonb(v_new));
      end if;
      out := out || jsonb_build_array(v);
    end loop;
    update public.products set variants = out where id = p.id;
  end loop;
end $$;
