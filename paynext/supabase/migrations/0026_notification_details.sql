-- Avisos de pago con cliente, orden, monto, método y tipo de orden, Order ID de Binance,
-- comprobante adjunto en Telegram y aviso de pago rechazado.
-- Se puede ejecutar más de una vez.

create or replace function private.notification_types(p_admin boolean) returns text[] language sql immutable set search_path = '' as $$
  select array['payment_verified', 'payment_review', 'payment_rejected', 'account_approved', 'plan_status']
    || case when p_admin then array['admin_new_merchant', 'admin_activation_request', 'admin_plan_paid', 'admin_plan_expiry'] else array[]::text[] end
$$;

-- Quien ya recibía avisos de pagos recibe también los rechazados.
update public.notification_prefs set types = array_append(types, 'payment_rejected')
  where types && array['payment_verified', 'payment_review'] and not ('payment_rejected' = any (types));

alter table public.notifications add column if not exists photo_path text;

-- Igual que notify_user, con la imagen que acompaña al mensaje de Telegram.
create or replace function private.notify_payment(p_user uuid, p_kind text, p_body text, p_photo text) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.app_notifications (user_id, kind, body) values (p_user, p_kind, p_body);
  if exists (select 1 from public.notification_prefs where user_id = p_user and telegram_chat_id is not null and p_kind = any (types)) then
    insert into public.notifications (user_id, kind, body, photo_path) values (p_user, p_kind, p_body, p_photo);
  end if;
end $$;
revoke all on function private.notify_payment(uuid, text, text, text) from public, anon, authenticated;

create or replace function private.trg_order_notify() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_kind text; v_body text;
begin
  if new.status is not distinct from old.status or new.status not in ('verified', 'review', 'rejected') then return new; end if;
  select owner_id into v_owner from public.merchants where id = new.merchant_id;
  v_kind := case new.status when 'verified' then 'payment_verified' when 'review' then 'payment_review' else 'payment_rejected' end;
  v_body := case new.status when 'verified' then '✅ Pago verificado' when 'review' then '⚠️ Pago en revisión' else '❌ Pago rechazado' end
    || E'\nCliente: ' || coalesce(nullif(new.customer_email, ''), nullif(new.customer_name, ''), 'sin correo')
    || E'\nOrden: ORD-' || new.number
    || E'\nMonto: ' || case when new.currency = 'USD'
         then 'US$ ' || translate(to_char(new.amount, 'FM999,999,990.00'), ',.', '.,')
         else private.fmt_pyg(new.amount) end
    || E'\nMétodo de pago: ' || case new.method when 'binance' then 'Binance Pay' else 'Transferencia bancaria' end
    || E'\nTipo de orden: ' || case
         when new.plan_id is not null then 'Pago de plan'
         when new.origin = 'api' then 'Creada vía API'
         else 'Enlace de pago' end;
  if new.method = 'binance' and coalesce(new.reference, '') <> '' then
    v_body := v_body || E'\nOrder ID: ' || new.reference;
  end if;
  if new.status = 'review' then
    v_body := v_body || E'\nMotivo: ' || coalesce(nullif(new.review_reason, ''), 'el pago no coincide del todo');
  end if;
  perform private.notify_payment(v_owner, v_kind, v_body, new.receipt_path);
  return new;
end $$;

-- El worker ahora recibe también la ruta del comprobante.
drop function if exists public.engine_notifications_pending(int);
create function public.engine_notifications_pending(p_limit int default 20)
returns table (id bigint, chat_id text, body text, photo_path text) language sql security definer set search_path = '' as $$
  select n.id, p.telegram_chat_id, n.body, n.photo_path
  from public.notifications n join public.notification_prefs p on p.user_id = n.user_id
  where n.sent_at is null and n.attempts < 5 and p.telegram_chat_id is not null and n.created_at > now() - interval '1 day'
  order by n.id limit greatest(1, least(p_limit, 50))
$$;
revoke all on function public.engine_notifications_pending(int) from public, anon, authenticated;
grant execute on function public.engine_notifications_pending(int) to service_role;
