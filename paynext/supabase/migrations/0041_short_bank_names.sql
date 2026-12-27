-- Tu Financiera (Billetera Mango) avisa solo «NOMBRE APELLIDO», aunque el comprobante traiga el nombre completo,
-- y todos esos pagos quedaban en revisión. Se admite cuando el banco da exactamente dos palabras, sin coma,
-- la primera es el primer nombre del comprador y la segunda figura después en su nombre.
-- Se puede ejecutar más de una vez.

create or replace function private.names_short(buyer text, bank text) returns boolean language plpgsql immutable set search_path = '' as $$
declare a text[] := regexp_split_to_array(btrim(regexp_replace(private.norm(buyer), '[^a-z0-9]+', ' ', 'g')), ' ');
  b text[] := regexp_split_to_array(btrim(regexp_replace(private.norm(bank), '[^a-z0-9]+', ' ', 'g')), ' ');
begin
  if position(',' in coalesce(bank, '')) > 0 or cardinality(b) <> 2 or cardinality(a) < 3 then return false; end if;
  if length(b[1]) < 2 or length(b[2]) < 3 or b[2] in ('del', 'los', 'las', 'san', 'dos', 'von', 'van') then return false; end if;
  return a[1] = b[1] and b[2] = any (a[2:]);
end $$;

create or replace function private.names_match(buyer text, bank text) returns boolean language sql immutable set search_path = '' as $$
  select private.names_match_one(buyer, bank) or private.names_short(buyer, bank)
      or exists (select 1 from unnest(private.holders(buyer)) h
                 where private.names_match_one(h, bank) or private.names_short(h, bank))
$$;
