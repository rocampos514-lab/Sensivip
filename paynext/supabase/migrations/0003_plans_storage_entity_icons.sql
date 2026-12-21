-- Planes: verificaciones por método y espacio para comprobantes; íconos de entidades.
alter table public.plans
  add column if not exists included_binance integer check (included_binance is null or included_binance >= 0),
  add column if not exists storage_mb integer check (storage_mb is null or storage_mb > 0);
-- included_verifications pasa a significar "transferencias por mes".

alter table public.bank_entities add column if not exists icon_path text;

insert into public.plans (name, price_pyg, included_verifications, included_binance, storage_mb, description, active, sort)
select v.* from (values
  ('Inicial',    30000,  300,  300, 1024,  'Para empezar a cobrar', true, 1),
  ('Personal',   85000, 1000, 1000, 3072,  'Para un comercio con ventas diarias', true, 2),
  ('Empresarial',240000,3000, 3000, 10240, 'Para alto volumen de cobros', true, 3)
) as v(name, price_pyg, included_verifications, included_binance, storage_mb, description, active, sort)
where not exists (select 1 from public.plans);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('entity-icons', 'entity-icons', true, 262144, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy entity_icons_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'entity-icons' and private.is_admin());
create policy entity_icons_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'entity-icons' and private.is_admin());
create policy entity_icons_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'entity-icons' and private.is_admin());
