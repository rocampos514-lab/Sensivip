-- ID de comercio de 6 dígitos (commerce_id). La cuenta usa una sola clave de API y cada petición indica el comercio.
-- Se puede ejecutar más de una vez.
create or replace function private.new_commerce_code() returns int language plpgsql volatile security definer set search_path = '' as $$
declare c int;
begin
  perform pg_advisory_xact_lock(hashtext('paynext.commerce_code'));
  loop
    c := 100000 + floor(random() * 900000)::int;
    exit when not exists (select 1 from public.merchants where commerce_code = c)
      and not exists (select 1 from public.stores where commerce_code = c);
  end loop;
  return c;
end $$;

alter table public.merchants add column if not exists commerce_code int;
alter table public.stores add column if not exists commerce_code int;
do $$ declare r record; begin
  for r in select id from public.merchants where commerce_code is null loop
    update public.merchants set commerce_code = private.new_commerce_code() where id = r.id;
  end loop;
  for r in select id from public.stores where commerce_code is null loop
    update public.stores set commerce_code = private.new_commerce_code() where id = r.id;
  end loop;
end $$;
alter table public.merchants alter column commerce_code set default private.new_commerce_code(), alter column commerce_code set not null;
alter table public.stores alter column commerce_code set default private.new_commerce_code(), alter column commerce_code set not null;
create unique index if not exists merchants_commerce_code on public.merchants (commerce_code);
create unique index if not exists stores_commerce_code on public.stores (commerce_code);
grant execute on function private.new_commerce_code() to authenticated, service_role;

-- La clave de la cuenta sirve para todos sus comercios; si cada uno puede cobrar se controla al crear la orden.
create or replace function public.engine_api_auth(p_hash bytea) returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.api_keys%rowtype; m public.merchants%rowtype; v_n int;
begin
  select * into k from public.api_keys where secret_hash = p_hash;
  if not found then return null; end if;
  update public.api_keys set last_used_at = now() where id = k.id;
  insert into public.api_hits (merchant_id, minute, n) values (k.merchant_id, date_trunc('minute', now()), 1)
    on conflict (merchant_id, minute) do update set n = public.api_hits.n + 1 returning n into v_n;
  delete from public.api_hits where merchant_id = k.merchant_id and minute < now() - interval '1 hour';
  select * into m from public.merchants where id = k.merchant_id;
  return jsonb_build_object('merchant_id', k.merchant_id, 'store_id', k.store_id, 'limited', v_n > 60,
    'active', m.status = 'active' and m.account_status = 'active' and (k.store_id is null or private.store_can_charge(k.store_id)));
end $$;
revoke all on function public.engine_api_auth(bytea) from public, anon, authenticated;
grant execute on function public.engine_api_auth(bytea) to service_role;

-- El webhook también dice de qué comercio es la orden.
create or replace function private.order_payload(o public.orders) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'order_id', 'ord_' || o.number, 'status', o.status, 'reference', nullif(o.merchant_reference, ''),
    'commerce_id', coalesce((select s.commerce_code from public.stores s where s.id = o.store_id), (select m.commerce_code from public.merchants m where m.id = o.merchant_id))::text,
    'amount', o.amount, 'currency', o.currency,
    'payment', case when o.status in ('verified', 'review') then jsonb_build_object('method', o.method, 'bank_reference', nullif(o.reference, ''), 'verified_at', o.verified_at) end)
$$;
