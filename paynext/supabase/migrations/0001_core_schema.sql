-- Paynext · esquema inicial (proyecto Supabase "PayNext")
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  notif_email text not null default '',
  notif_telegram text not null default '',
  notif_prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.merchants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  slug text not null unique,
  public_key text not null unique,
  trade_name text not null,
  legal_name text not null default '',
  ruc text not null default '',
  category text not null default 'Otro',
  city text not null default '',
  address text not null default '',
  email text not null default '',
  phone text not null default '',
  website text not null default '',
  default_currency text not null default 'PYG' check (default_currency in ('PYG','USD')),
  status text not null default 'active' check (status in ('active','paused')),
  mailbox_address text not null default '',
  order_expiry_min int not null default 30 check (order_expiry_min between 5 and 1440),
  tolerance_pyg int not null default 0 check (tolerance_pyg >= 0),
  tolerance_usd numeric(6,2) not null default 0.01 check (tolerance_usd >= 0),
  require_name boolean not null default true,
  auto_review boolean not null default true,
  receipt_email boolean not null default true,
  timezone text not null default 'America/Asuncion',
  language text not null default 'es-PY',
  ip_allowlist text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  bank text not null,
  holder text not null,
  account_type text not null default 'Cuenta corriente',
  currency text not null check (currency in ('PYG','USD')),
  number text not null check (number ~ '^[0-9]{6,20}$'),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.bank_accounts (merchant_id);

create table public.binance_accounts (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null unique references public.merchants(id) on delete cascade,
  pay_id text not null check (pay_id ~ '^[0-9]{6,20}$'),
  nickname text not null default '',
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  sku text,
  price numeric(18,2) not null check (price > 0),
  currency text not null check (currency in ('PYG','USD')),
  stock int check (stock >= 0),
  active boolean not null default true,
  description text not null default '',
  created_at timestamptz not null default now()
);
create index on public.products (merchant_id);
create unique index products_sku_uniq on public.products (merchant_id, sku) where sku is not null;

create table public.payment_links (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  amount numeric(18,2) check (amount > 0),
  currency text not null check (currency in ('PYG','USD')),
  methods text[] not null check (cardinality(methods) > 0 and methods <@ array['transfer','binance']),
  usage_limit int check (usage_limit > 0),
  expires_on date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (merchant_id, slug)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 10001),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  link_id uuid references public.payment_links(id) on delete set null,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null default '',
  qty int not null default 1 check (qty > 0),
  customer_name text not null default '',
  customer_email text not null default '',
  amount numeric(18,2) not null check (amount > 0),
  currency text not null check (currency in ('PYG','USD')),
  method text not null check (method in ('transfer','binance')),
  status text not null default 'pending' check (status in ('pending','review','verified','rejected','expired')),
  reference text not null default '',
  from_bank text,
  review_reason text,
  reject_reason text,
  fee numeric(18,2),
  detected_at timestamptz,
  verified_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.orders (merchant_id, created_at desc);
create index on public.orders (link_id);
create index on public.orders (product_id);

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  hint text not null,
  secret_hash bytea not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index on public.api_keys (merchant_id);

create table public.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null unique references public.merchants(id) on delete cascade,
  url text not null check (url ~ '^https://'),
  secret text not null default ('pn_whk_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
  events text[] not null default array['order.verified','order.rejected','order.expired'],
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  event text not null,
  status_code int,
  duration_ms int,
  attempts int not null default 1,
  created_at timestamptz not null default now()
);
create index on public.webhook_deliveries (merchant_id, created_at desc);
create index on public.webhook_deliveries (order_id);

create or replace function private.owns_merchant(m uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.merchants where id = m and owner_id = (select auth.uid())) $$;
revoke all on function private.owns_merchant(uuid) from public;
grant execute on function private.owns_merchant(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.merchants enable row level security;
alter table public.bank_accounts enable row level security;
alter table public.binance_accounts enable row level security;
alter table public.products enable row level security;
alter table public.payment_links enable row level security;
alter table public.orders enable row level security;
alter table public.api_keys enable row level security;
alter table public.webhook_endpoints enable row level security;
alter table public.webhook_deliveries enable row level security;

create policy profiles_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy merchants_select on public.merchants for select to authenticated using (owner_id = (select auth.uid()));
create policy merchants_update on public.merchants for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy bank_all on public.bank_accounts for all to authenticated using (private.owns_merchant(merchant_id)) with check (private.owns_merchant(merchant_id));
create policy binance_all on public.binance_accounts for all to authenticated using (private.owns_merchant(merchant_id)) with check (private.owns_merchant(merchant_id));
create policy products_all on public.products for all to authenticated using (private.owns_merchant(merchant_id)) with check (private.owns_merchant(merchant_id));
create policy links_all on public.payment_links for all to authenticated using (private.owns_merchant(merchant_id)) with check (private.owns_merchant(merchant_id));
create policy webhook_all on public.webhook_endpoints for all to authenticated using (private.owns_merchant(merchant_id)) with check (private.owns_merchant(merchant_id));
create policy orders_select on public.orders for select to authenticated using (private.owns_merchant(merchant_id));
create policy apikeys_select on public.api_keys for select to authenticated using (private.owns_merchant(merchant_id));
create policy deliveries_select on public.webhook_deliveries for select to authenticated using (private.owns_merchant(merchant_id));

revoke all on all tables in schema public from anon, authenticated;
grant select on public.orders, public.webhook_deliveries to authenticated;
grant select, insert, update, delete on public.bank_accounts, public.binance_accounts, public.products, public.payment_links, public.webhook_endpoints to authenticated;
grant select, update (full_name, phone, notif_email, notif_telegram, notif_prefs) on public.profiles to authenticated;
grant select on public.merchants to authenticated;
grant update (trade_name, legal_name, ruc, category, city, address, email, phone, website, default_currency, status, mailbox_address, order_expiry_min, tolerance_pyg, tolerance_usd, require_name, auto_review, receipt_email, timezone, language, ip_allowlist) on public.merchants to authenticated;
grant select (id, merchant_id, hint, created_at, last_used_at) on public.api_keys to authenticated;

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1));
  v_store text := coalesce(nullif(trim(new.raw_user_meta_data->>'store_name'), ''), v_name);
  v_base text;
  v_slug text;
  n int := 0;
begin
  v_base := trim(both '-' from regexp_replace(lower(translate(v_store, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')), '[^a-z0-9]+', '-', 'g'));
  if v_base = '' then v_base := 'comercio'; end if;
  v_base := left(v_base, 32);
  v_slug := v_base;
  while exists (select 1 from public.merchants where slug = v_slug) loop
    n := n + 1; v_slug := v_base || '-' || n;
  end loop;
  insert into public.profiles (id, full_name, notif_email) values (new.id, v_name, coalesce(new.email, ''));
  insert into public.merchants (owner_id, slug, public_key, trade_name, email)
  values (new.id, v_slug, 'pn_pub_' || replace(gen_random_uuid()::text, '-', ''), v_store, coalesce(new.email, ''));
  return new;
end $$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
for each row execute function private.handle_new_user();

create or replace function public.rotate_api_key()
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_merchant uuid;
  v_secret text := 'pn_sec_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select id into v_merchant from public.merchants where owner_id = (select auth.uid());
  if v_merchant is null then raise exception 'Comercio no encontrado'; end if;
  delete from public.api_keys where merchant_id = v_merchant;
  insert into public.api_keys (merchant_id, hint, secret_hash)
  values (v_merchant, left(v_secret, 11) || '…' || right(v_secret, 4), sha256(convert_to(v_secret, 'utf8')));
  return v_secret;
end $$;
revoke all on function public.rotate_api_key() from public, anon;
grant execute on function public.rotate_api_key() to authenticated;

create or replace function public.resolve_order(p_order uuid, p_decision text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_decision not in ('approve','reject') then raise exception 'Decisión inválida'; end if;
  update public.orders o set
    status = case p_decision when 'approve' then 'verified' else 'rejected' end,
    verified_at = case p_decision when 'approve' then now() else o.verified_at end,
    reject_reason = case p_decision when 'reject' then 'Rechazada manualmente' else o.reject_reason end
  where o.id = p_order and o.status = 'review' and private.owns_merchant(o.merchant_id);
  if not found then raise exception 'La orden no está disponible para revisión'; end if;
end $$;
revoke all on function public.resolve_order(uuid, text) from public, anon;
grant execute on function public.resolve_order(uuid, text) to authenticated;
