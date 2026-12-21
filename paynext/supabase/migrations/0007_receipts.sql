-- Comprobantes del comprador: lectura con IA, guardado privado por 30 días y dato "primeros 4 dígitos" para Banco Familiar.

alter table public.bank_entities drop constraint if exists bank_entities_payer_id_kind_check;
alter table public.bank_entities add constraint bank_entities_payer_id_kind_check
  check (payer_id_kind in ('account_last4', 'account_first4', 'account_full', 'phone_last4'));

alter table public.orders
  add column if not exists receipt_path text,
  add column if not exists receipt_data jsonb,
  add column if not exists receipt_attempts int not null default 0;

-- La cuenta de origen del aviso de Solar viene completa y con ceros a la izquierda; Familiar muestra en su comprobante los primeros 4 dígitos significativos.
create or replace function private.mismatch(o public.orders, n public.bank_notices) returns text language plpgsql stable set search_path = '' as $$
declare e public.bank_entities%rowtype; m public.merchants%rowtype; pd text := private.digits(n.payer_account);
begin
  select * into m from public.merchants where id = o.merchant_id;
  select * into e from public.bank_entities where id = o.entity_id;
  if o.status = 'expired' or n.received_at > o.expires_at then return 'El pago llegó después del vencimiento de la orden'; end if;
  if e.id is null or private.norm(e.email_name) <> private.norm(n.entity_name) then return 'La entidad del aviso no coincide con la elegida por el comprador'; end if;
  if e.payer_id_kind = 'account_full' then
    if private.digits(o.payer_identifier) <> pd then return 'La cuenta de origen no coincide'; end if;
  elsif e.payer_id_kind = 'account_first4' then
    if left(ltrim(pd, '0'), 4) <> private.digits(o.payer_identifier) then return 'Los primeros dígitos de la cuenta de origen no coinciden'; end if;
  elsif right(pd, 4) <> right(private.digits(o.payer_identifier), 4) then
    return 'Los últimos dígitos de la cuenta de origen no coinciden';
  end if;
  if m.require_name and private.norm(o.customer_name) <> '' and not private.names_match(o.customer_name, n.payer_name) then
    return 'El nombre del pagador no coincide';
  end if;
  if not exists (select 1 from public.bank_accounts b where b.merchant_id = o.merchant_id and b.bank = 'Solar Banco'
      and (private.digits(b.number) = private.digits(n.credit_account) or (length(private.digits(n.credit_account)) between 1 and 8 and private.digits(b.number) like '%' || private.digits(n.credit_account)))) then
    return 'La cuenta acreditada no es la del comercio';
  end if;
  return null;
end $$;

update public.bank_entities set payer_id_kind = 'account_first4' where email_name = 'BANCO FAMILIAR';

-- Bucket privado: solo el servidor escribe; el comercio y el administrador leen los de su comercio.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 2097152, array['image/jpeg'])
on conflict (id) do nothing;
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (private.is_admin() or private.owns_merchant(((storage.foldername(name))[1])::uuid)));

-- Limpieza a los 30 días: el worker pide la lista, borra los archivos y luego marca las órdenes.
create or replace function public.engine_receipts_expired(p_days int default 30)
returns table (order_id uuid, path text) language sql stable security definer set search_path = '' as $$
  select id, receipt_path from public.orders where receipt_path is not null and created_at < now() - make_interval(days => p_days) limit 200
$$;
create or replace function public.engine_receipts_cleared(p_ids uuid[]) returns int language sql security definer set search_path = '' as $$
  with x as (update public.orders set receipt_path = null, receipt_data = null where id = any (p_ids) returning 1) select count(*)::int from x
$$;
revoke all on function public.engine_receipts_expired(int), public.engine_receipts_cleared(uuid[]) from public, anon, authenticated;
grant execute on function public.engine_receipts_expired(int), public.engine_receipts_cleared(uuid[]) to service_role;

-- Tope de lecturas por orden (cada una cuesta una llamada a OpenAI); el incremento es atómico.
create or replace function public.engine_receipt_attempt(p_token text) returns boolean language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.orders set receipt_attempts = receipt_attempts + 1
  where public_token = p_token and status = 'pending' and receipt_attempts < 4;
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function public.engine_receipt_attempt(text) from public, anon, authenticated;
grant execute on function public.engine_receipt_attempt(text) to service_role;
