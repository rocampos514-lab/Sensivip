-- Columna que faltaba: origen de la orden (enlace de pago o API). Sin ella falla la verificación.
alter table public.orders add column if not exists origin text not null default 'link' check (origin in ('link', 'api'));
update public.orders set origin = 'api' where link_id is null and plan_id is null and (return_url is not null or coalesce(merchant_reference, '') <> '');
