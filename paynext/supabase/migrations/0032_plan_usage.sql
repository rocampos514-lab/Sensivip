-- Uso del plan: el cupo se cuenta por mes del plan (no por mes calendario), el cambio de plan
-- empieza al vencer el actual y el plan de una cuenta que ya pagó solo cambia pagando.

alter table public.merchants add column if not exists next_plan_id uuid references public.plans(id) on delete set null;
-- Con fecha, el mes del plan nuevo ya está pagado y empieza ese día. Sin fecha, es solo la elección para el próximo pago.
alter table public.merchants add column if not exists next_plan_from timestamptz;

-- Tramo de un mes que está corriendo. Se ancla en el vencimiento, así los meses pagados por adelantado
-- quedan cada uno con su propio cupo. Sin plan o sin vencimiento se usa el mes calendario.
create or replace function private.usage_period(p_merchant uuid, out period_from timestamptz, out period_to timestamptz)
language plpgsql stable set search_path = '' as $$
declare m public.merchants%rowtype; k int := 0;
begin
  select * into m from public.merchants where id = p_merchant;
  if m.plan_id is null or m.plan_expires_at is null then
    period_from := date_trunc('month', now() at time zone 'America/Asuncion') at time zone 'America/Asuncion';
    period_to := (date_trunc('month', now() at time zone 'America/Asuncion') + interval '1 month') at time zone 'America/Asuncion';
    return;
  end if;
  while m.plan_expires_at - make_interval(months => k + 1) > now() loop k := k + 1; end loop;
  period_to := m.plan_expires_at - make_interval(months => k);
  period_from := m.plan_expires_at - make_interval(months => k + 1);
end $$;

-- El motor de órdenes ya consulta esta función; ahora cuenta desde el inicio del mes del plan.
create or replace function private.usage_this_month(p_merchant uuid, p_method text) returns int language sql stable set search_path = '' as $$
  select count(*)::int from public.usage_events
  where merchant_id = p_merchant and method = p_method
    and counted_at >= (select period_from from private.usage_period(p_merchant))
$$;

-- Consumo de la cuenta de quien consulta, para la pantalla "Uso".
create or replace function public.plan_usage() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.merchants%rowtype; p record;
begin
  select * into m from public.merchants where owner_id = auth.uid();
  if not found or not private.owns_merchant(m.id) then raise exception 'Sin permiso'; end if;
  select * into p from private.usage_period(m.id);
  return jsonb_build_object(
    'period_from', p.period_from, 'period_to', p.period_to,
    'transfer', private.usage_this_month(m.id, 'transfer'),
    'binance', private.usage_this_month(m.id, 'binance'),
    'storage_bytes', (select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o where o.bucket_id = 'receipts' and o.name like m.id::text || '/%'));
end $$;
revoke all on function public.plan_usage() from public, anon;
grant execute on function public.plan_usage() to authenticated;

-- Elegir el plan que sigue. Elegir el plan actual anula el cambio. Con el mes nuevo ya pagado no se modifica.
create or replace function public.schedule_plan_change(p_plan uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype;
begin
  select * into m from public.merchants where owner_id = auth.uid() for update;
  if not found or not private.owns_merchant(m.id) then raise exception 'Sin permiso'; end if;
  if m.account_status <> 'active' or m.plan_id is null or m.plan_expires_at is null or m.plan_expires_at <= now() or private.is_exempt(m) then
    raise exception 'plan_change_unavailable';
  end if;
  if m.next_plan_from is not null and m.next_plan_from > now() then raise exception 'plan_change_locked'; end if;
  if not exists (select 1 from public.plans where id = p_plan and active) then raise exception 'plan_not_found'; end if;
  update public.merchants set next_plan_id = nullif(p_plan, m.plan_id), next_plan_from = null where id = m.id;
end $$;
revoke all on function public.schedule_plan_change(uuid) from public, anon;
grant execute on function public.schedule_plan_change(uuid) to authenticated;

-- El plan se elige libremente durante el alta. Después solo lo cambian un pago, el vencimiento o el administrador.
create or replace function private.trg_plan_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and new.plan_id is distinct from old.plan_id and not private.is_admin()
     and (old.plan_expires_at is not null or old.account_status not in ('onboarding', 'pending_review')) then
    raise exception 'plan_change_requires_payment';
  end if;
  return new;
end $$;
drop trigger if exists merchants_plan_guard on public.merchants;
create trigger merchants_plan_guard before update of plan_id on public.merchants for each row execute function private.trg_plan_guard();

create or replace function private.trg_plan_paid() returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.merchants%rowtype; pl public.plans%rowtype; v_exp timestamptz; v_running boolean; v_locked boolean;
  v_plan uuid; v_next uuid; v_from timestamptz; v_msg text;
begin
  if new.status <> 'verified' or old.status = 'verified' or new.plan_id is null or new.payer_merchant_id is null then return new; end if;
  select * into m from public.merchants where id = new.payer_merchant_id for update;
  if not found then return new; end if;
  v_running := m.account_status = 'active' and m.plan_expires_at is not null and m.plan_expires_at > now();
  v_locked := v_running and m.next_plan_from is not null and m.next_plan_from > now();
  v_exp := case when v_running then m.plan_expires_at else now() end + interval '1 month';
  v_plan := new.plan_id; v_next := null; v_from := null;
  if v_locked then
    -- Ya hay un plan confirmado para después. Si llega el pago de otro, vale el más barato de los dos.
    v_plan := m.plan_id; v_from := m.next_plan_from; v_next := m.next_plan_id;
    if new.plan_id <> m.next_plan_id then
      select id into v_next from public.plans where id in (new.plan_id, m.next_plan_id) order by price_pyg limit 1;
    end if;
  elsif v_running and m.plan_id is not null and new.plan_id <> m.plan_id then
    v_plan := m.plan_id; v_next := new.plan_id; v_from := m.plan_expires_at;
  end if;
  update public.merchants set plan_id = v_plan, next_plan_id = v_next, next_plan_from = v_from, plan_expires_at = v_exp,
    expiring_notified_at = null, overdue_notified_at = null,
    account_status = case when account_status = 'suspended' then 'suspended' else 'active' end
    where id = m.id;
  select * into pl from public.plans where id = coalesce(v_next, v_plan);
  v_msg := 'Pago de plan recibido: ' || coalesce(pl.name, 'plan') || E'\nTu comercio está activo hasta el ' || private.fmt_date(v_exp) || '.';
  if v_next is not null then v_msg := v_msg || E'\nEl plan ' || coalesce(pl.name, '') || ' empieza el ' || private.fmt_date(v_from) || '.'; end if;
  perform private.notify_user(m.owner_id, 'plan_status', v_msg);
  perform private.notify_admins('admin_plan_paid', 'Plan pagado: ' || coalesce(nullif(m.trade_name, ''), 'comercio') || ' · ' || coalesce(pl.name, 'plan') || E'\nVence el ' || private.fmt_date(v_exp) || '.');
  return new;
end $$;

create or replace function public.engine_expire_plans() returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  -- Empieza el plan nuevo que ya estaba pagado.
  update public.merchants set plan_id = next_plan_id, next_plan_id = null, next_plan_from = null
    where next_plan_id is not null and next_plan_from <= now();
  for r in select * from public.merchants m where m.account_status = 'active' and m.plan_expires_at is not null and m.plan_expires_at <= now() and not private.is_exempt(m) for update loop
    update public.merchants set account_status = 'paused' where id = r.id;
    perform private.notify_user(r.owner_id, 'plan_status', 'Tu plan venció y tu comercio quedó en pausa. Renová desde el panel para volver a cobrar.');
    perform private.notify_admins('admin_plan_expiry', 'Plan vencido: ' || coalesce(nullif(r.trade_name, ''), 'comercio') || ' quedó en pausa.');
  end loop;
  for r in select * from public.merchants m where m.account_status = 'active' and m.plan_expires_at > now() and m.plan_expires_at <= now() + interval '3 days' and m.expiring_notified_at is null and not private.is_exempt(m) for update loop
    update public.merchants set expiring_notified_at = now() where id = r.id;
    perform private.notify_user(r.owner_id, 'plan_status', 'Tu plan vence el ' || private.fmt_date(r.plan_expires_at) || '. Renovalo desde el panel para no pausar tus cobros.');
  end loop;
  for r in select * from public.merchants m where m.account_status = 'paused' and m.plan_expires_at is not null and m.plan_expires_at <= now() - interval '3 days' and m.overdue_notified_at is null and not private.is_exempt(m) for update loop
    update public.merchants set overdue_notified_at = now() where id = r.id;
    perform private.notify_admins('admin_plan_expiry', 'Pasaron 3 días sin renovar: ' || coalesce(nullif(r.trade_name, ''), 'comercio') || E'.\nSuspendé su llave en la VPS.');
  end loop;
end $$;
revoke all on function public.engine_expire_plans() from public, anon, authenticated;
grant execute on function public.engine_expire_plans() to service_role;
