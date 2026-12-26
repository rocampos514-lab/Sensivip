-- Cursor de lectura del worker por buzón (UIDVALIDITY + último UID leído).
-- Solo lo escribe el worker con la clave de servicio; el administrador puede consultarlo.
create table public.mailbox_cursors (
  merchant_id uuid primary key references public.merchants(id) on delete cascade,
  uidvalidity bigint not null,
  last_uid bigint not null default 0,
  last_ok_at timestamptz,
  last_error text not null default ''
);
alter table public.mailbox_cursors enable row level security;
create policy cursors_admin_select on public.mailbox_cursors for select to authenticated using (private.is_admin());
revoke all on public.mailbox_cursors from anon, authenticated;
grant select on public.mailbox_cursors to authenticated;
