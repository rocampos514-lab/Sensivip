-- Un comercio solo se activa (o reactiva) con el plan pagado. La activación manual ya no regala un mes.
-- El pago del plan sigue activando la cuenta solo (trg_plan_paid). Se puede ejecutar más de una vez.
create or replace function public.admin_set_account_status(p_merchant uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
declare m public.merchants%rowtype;
begin
  if not private.is_admin() then raise exception 'Sin permiso'; end if;
  if p_status not in ('onboarding', 'pending_review', 'active', 'paused', 'suspended') then raise exception 'Estado inválido'; end if;
  select * into m from public.merchants where id = p_merchant for update;
  if not found then raise exception 'Comercio no encontrado'; end if;
  if p_status = 'active' and not private.is_exempt(m) and (m.plan_expires_at is null or m.plan_expires_at <= now()) then
    raise exception 'plan_unpaid';
  end if;
  update public.merchants set account_status = p_status,
    expiring_notified_at = case when p_status = 'active' then null else expiring_notified_at end,
    overdue_notified_at = case when p_status = 'active' then null else overdue_notified_at end
    where id = p_merchant;
end $$;
revoke all on function public.admin_set_account_status(uuid, text) from public, anon;
grant execute on function public.admin_set_account_status(uuid, text) to authenticated;
