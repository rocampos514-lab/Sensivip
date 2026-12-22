-- Enlaces donde el cliente elige el método: monto en guaraníes (transferencia) y en dólares (Binance Pay).
alter table public.payment_links add column if not exists amount_usd numeric(18,2) check (amount_usd > 0);
alter table public.payment_links add column if not exists choice boolean not null default false;
alter table public.payment_links drop constraint if exists payment_links_choice_check;
alter table public.payment_links add constraint payment_links_choice_check check (not choice or (currency = 'PYG' and methods @> array['transfer','binance'] and amount is not null and amount_usd is not null));
