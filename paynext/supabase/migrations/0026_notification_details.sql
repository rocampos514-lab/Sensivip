-- Avisos de pago con cliente, orden, monto, método y tipo de orden, y aviso de pago rechazado.
-- Se puede ejecutar más de una vez.

create or replace function private.notification_types(p_admin boolean) returns text[] language sql immutable set search_path = '' as $$
  select array['payment_verified', 'payment_review', 'payment_rejected', 'account_approved', 'plan_status']
    || case when p_admin then array['admin_new_merchant', 'admin_activation_request', 'admin_plan_paid', 'admin_plan_expiry'] else array[]::text[] end
$$;

-- Quien ya recibía avisos de pagos recibe también los rechazados.
update public.notification_prefs set types = array_append(types, 'payment_rejected')
  where types && array['payment_verified', 'payment_review'] and not ('payment_rejected' = any (types));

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
  if new.status = 'review' then
    v_body := v_body || E'\nMotivo: ' || coalesce(nullif(new.review_reason, ''), 'el pago no coincide del todo');
  end if;
  perform private.notify_user(v_owner, v_kind, v_body);
  return new;
end $$;
