-- Solar escribe el nombre del pagador como "APELLIDO APELLIDO, NOMBRE": la coma pegada a una palabra impedía la coincidencia.
create or replace function private.names_match(buyer text, bank text) returns boolean language plpgsql immutable set search_path = '' as $$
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
