-- Credenciales por comercio (clave de aplicación de Gmail, claves de Binance).
-- El secreto vive cifrado en Supabase Vault. Los clientes nunca lo leen: solo
-- el service_role (funciones Edge y worker) puede guardarlo, leerlo o borrarlo.

create table public.merchant_credentials (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  kind text not null check (kind in ('gmail', 'binance')),
  vault_secret_id uuid not null,
  hint text not null default '',
  status text not null default 'pending' check (status in ('pending', 'verified', 'failed')),
  status_detail text not null default '',
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, kind)
);
create index on public.merchant_credentials (merchant_id);

alter table public.merchant_credentials enable row level security;
create policy credentials_select on public.merchant_credentials for select to authenticated
  using (private.owns_merchant(merchant_id) or private.is_admin());
revoke all on public.merchant_credentials from anon, authenticated;
grant select (id, merchant_id, kind, hint, status, status_detail, checked_at, updated_at) on public.merchant_credentials to authenticated;

create or replace function public.store_merchant_credential(p_merchant uuid, p_kind text, p_secret text, p_hint text, p_status text, p_detail text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text := 'merchant:' || p_merchant::text || ':' || p_kind;
begin
  if p_kind not in ('gmail', 'binance') then raise exception 'tipo inválido'; end if;
  if coalesce(length(p_secret), 0) < 8 then raise exception 'secreto inválido'; end if;
  select vault_secret_id into v_id from public.merchant_credentials where merchant_id = p_merchant and kind = p_kind;
  if v_id is null then
    v_id := vault.create_secret(p_secret, v_name, 'Credencial de comercio');
    insert into public.merchant_credentials (merchant_id, kind, vault_secret_id, hint, status, status_detail, checked_at)
    values (p_merchant, p_kind, v_id, p_hint, p_status, p_detail, now());
  else
    perform vault.update_secret(v_id, p_secret, v_name, 'Credencial de comercio');
    update public.merchant_credentials
      set hint = p_hint, status = p_status, status_detail = p_detail, checked_at = now(), updated_at = now()
      where merchant_id = p_merchant and kind = p_kind;
  end if;
end $$;

create or replace function public.read_merchant_credential(p_merchant uuid, p_kind text)
returns text language sql security definer set search_path = '' stable as $$
  select s.decrypted_secret from public.merchant_credentials c
  join vault.decrypted_secrets s on s.id = c.vault_secret_id
  where c.merchant_id = p_merchant and c.kind = p_kind
$$;

create or replace function public.delete_merchant_credential(p_merchant uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select vault_secret_id into v_id from public.merchant_credentials where merchant_id = p_merchant and kind = p_kind;
  if v_id is null then return; end if;
  delete from public.merchant_credentials where merchant_id = p_merchant and kind = p_kind;
  delete from vault.secrets where id = v_id;
end $$;

revoke all on function public.store_merchant_credential(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.read_merchant_credential(uuid, text) from public, anon, authenticated;
revoke all on function public.delete_merchant_credential(uuid, text) from public, anon, authenticated;
grant execute on function public.store_merchant_credential(uuid, text, text, text, text, text) to service_role;
grant execute on function public.read_merchant_credential(uuid, text) to service_role;
grant execute on function public.delete_merchant_credential(uuid, text) to service_role;

-- Solo se puede enviar a revisión con las credenciales de los métodos elegidos.
create or replace function public.submit_for_activation()
returns void language plpgsql security definer set search_path = ''
as $$
declare m public.merchants%rowtype;
begin
  select * into m from public.merchants where owner_id = (select auth.uid());
  if not found then raise exception 'Comercio no encontrado'; end if;
  if m.account_status <> 'onboarding' then raise exception 'La cuenta ya fue enviada a revisión'; end if;
  if not (m.accepts_transfer or m.accepts_binance) then raise exception 'Elegí al menos un método de cobro'; end if;
  if m.accepts_transfer and not exists (select 1 from public.bank_accounts where merchant_id = m.id) then raise exception 'Cargá tu cuenta de Solar Banco'; end if;
  if m.accepts_transfer and not exists (select 1 from public.merchant_credentials where merchant_id = m.id and kind = 'gmail') then raise exception 'Conectá tu correo de avisos'; end if;
  if m.accepts_binance and not exists (select 1 from public.binance_accounts where merchant_id = m.id) then raise exception 'Cargá tu Pay ID de Binance'; end if;
  if m.accepts_binance and not exists (select 1 from public.merchant_credentials where merchant_id = m.id and kind = 'binance') then raise exception 'Conectá tu clave de Binance'; end if;
  if exists (select 1 from public.plans where active) and m.plan_id is null then raise exception 'Elegí un plan'; end if;
  update public.merchants set account_status = 'pending_review', activation_requested_at = now() where id = m.id;
end $$;
