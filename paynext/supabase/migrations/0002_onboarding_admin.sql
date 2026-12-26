-- Paynext · estado de cuenta, asistente de alta, administración, entidades, planes y logos

alter table public.merchants
  add column account_status text not null default 'onboarding' check (account_status in ('onboarding','pending_review','active','suspended')),
  add column onboarding_step int not null default 1 check (onboarding_step between 1 and 6),
  add column logo_path text,
  add column plan_id uuid,
  add column accepts_transfer boolean not null default true,
  add column accepts_binance boolean not null default false,
  add column activation_requested_at timestamptz;

alter table public.profiles add column is_admin boolean not null default false;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select is_admin from public.profiles where id = (select auth.uid())), false) $$;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  price_pyg int not null check (price_pyg >= 0),
  included_verifications int check (included_verifications > 0),
  description text not null default '',
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.merchants add constraint merchants_plan_fk foreign key (plan_id) references public.plans(id) on delete set null;
create index on public.merchants (plan_id);

-- Entidades de origen que ve el comprador en el checkout
create table public.bank_entities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  email_name text not null check (length(trim(email_name)) > 0),
  payer_id_kind text not null default 'account_last4' check (payer_id_kind in ('account_last4','account_full','phone_last4')),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create unique index bank_entities_name_uniq on public.bank_entities (lower(name));

alter table public.plans enable row level security;
alter table public.bank_entities enable row level security;

create policy plans_select on public.plans for select to authenticated using (active or private.is_admin());
create policy plans_admin_write on public.plans for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy entities_select on public.bank_entities for select to authenticated using (active or private.is_admin());
create policy entities_admin_write on public.bank_entities for all to authenticated using (private.is_admin()) with check (private.is_admin());

-- Lectura de administración
create policy merchants_admin_select on public.merchants for select to authenticated using (private.is_admin());
create policy profiles_admin_select on public.profiles for select to authenticated using (private.is_admin());
create policy bank_admin_select on public.bank_accounts for select to authenticated using (private.is_admin());
create policy binance_admin_select on public.binance_accounts for select to authenticated using (private.is_admin());

grant select on public.plans, public.bank_entities to authenticated;
grant insert, update, delete on public.plans, public.bank_entities to authenticated;
grant update (onboarding_step, logo_path, plan_id, accepts_transfer, accepts_binance) on public.merchants to authenticated;

-- Solo Solar Banco en guaraníes para recibir transferencias
alter table public.bank_accounts add constraint bank_accounts_solar_only check (bank = 'Solar Banco' and currency = 'PYG') not valid;

-- El comercio solicita la activación; la aprobación es manual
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
  if m.accepts_binance and not exists (select 1 from public.binance_accounts where merchant_id = m.id) then raise exception 'Cargá tu Pay ID de Binance'; end if;
  if exists (select 1 from public.plans where active) and m.plan_id is null then raise exception 'Elegí un plan'; end if;
  update public.merchants set account_status = 'pending_review', activation_requested_at = now() where id = m.id;
end $$;
revoke all on function public.submit_for_activation() from public, anon;
grant execute on function public.submit_for_activation() to authenticated;

create or replace function public.admin_set_account_status(p_merchant uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Sin permiso'; end if;
  if p_status not in ('onboarding','pending_review','active','suspended') then raise exception 'Estado inválido'; end if;
  update public.merchants set account_status = p_status where id = p_merchant;
  if not found then raise exception 'Comercio no encontrado'; end if;
end $$;
revoke all on function public.admin_set_account_status(uuid, text) from public, anon;
grant execute on function public.admin_set_account_status(uuid, text) to authenticated;

-- Logos de comercio (lectura pública, escritura solo del dueño)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 524288, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy logos_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and private.owns_merchant(((storage.foldername(name))[1])::uuid));
create policy logos_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and private.owns_merchant(((storage.foldername(name))[1])::uuid));
create policy logos_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$' and private.owns_merchant(((storage.foldername(name))[1])::uuid));
