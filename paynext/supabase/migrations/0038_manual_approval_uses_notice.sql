-- Aprobar a mano una orden en revisión ahora consume el aviso del banco que la dejó en revisión.
-- Antes el aviso quedaba disponible y la misma transferencia podía aprobar otra orden.
-- Se puede ejecutar más de una vez.

create or replace function public.resolve_order(p_order uuid, p_decision text)
returns void language plpgsql security definer set search_path = '' as $$
declare n public.bank_notices%rowtype;
begin
  if p_decision not in ('approve','reject') then raise exception 'Decisión inválida'; end if;
  update public.orders o set
    status = case p_decision when 'approve' then 'verified' else 'rejected' end,
    verified_at = case p_decision when 'approve' then now() else o.verified_at end,
    reject_reason = case p_decision when 'reject' then 'Rechazada manualmente' else o.reject_reason end
  where o.id = p_order and o.status = 'review' and private.owns_merchant(o.merchant_id);
  if not found then raise exception 'La orden no está disponible para revisión'; end if;
  if p_decision = 'approve' then
    select * into n from public.bank_notices where order_id = p_order and status = 'review' order by received_at limit 1;
    if found then
      update public.bank_notices set status = 'matched', detail = '' where order_id = p_order and status = 'review';
      update public.orders set reference = n.operation_number, from_bank = n.entity_name, detected_at = n.received_at
        where id = p_order and coalesce(reference, '') = '';
    end if;
  end if;
end $$;
revoke all on function public.resolve_order(uuid, text) from public, anon;
grant execute on function public.resolve_order(uuid, text) to authenticated;

-- Avisos que quedaron sueltos en órdenes ya aprobadas a mano.
update public.bank_notices n set status = 'matched', detail = ''
  from public.orders o where o.id = n.order_id and n.status = 'review' and o.status = 'verified';
