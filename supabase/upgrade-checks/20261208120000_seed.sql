-- Upgrade check for migration 20261208120000 (CI job "Migration upgrade check"), step 1: run on a
-- database migrated up to the step before it. Seeds purchases from before 14.8b: one fund bought
-- twice (a holding with two purchases), a share bought once, and an archived purchase, then keeps
-- each holding's totals. Fictional users and instruments only.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('5f000000-0000-4000-8000-000000000001', 'upgrade-purchases@example.test');

insert into public.instruments (id, source, source_code, isin, symbol, name, kind, last_price_scaled, price_date) values
  ('5f100000-0000-4000-8000-000000000001', 'amfi', '990001', null, null, 'Upgrade Check Flexi Cap Fund', 'fund', 523456, current_date - 1),
  ('5f100000-0000-4000-8000-000000000002', 'bse', '990002', null, 'UPCHK', 'Upgrade Check Ltd', 'share', 14000000, current_date - 1);

select set_config('request.jwt.claims', '{"sub": "5f000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, idempotency_key) values
  ('5f100000-0000-4000-8000-000000000001', 955190, 523456, current_date - 60, '5f200000-0000-4000-8000-000000000001'),
  ('5f100000-0000-4000-8000-000000000001', 401234, 498765, current_date - 30, '5f200000-0000-4000-8000-000000000002'),
  ('5f100000-0000-4000-8000-000000000002', 100000, 12500000, current_date - 90, '5f200000-0000-4000-8000-000000000003'),
  ('5f100000-0000-4000-8000-000000000002', 20000, 13000000, current_date - 10, '5f200000-0000-4000-8000-000000000004');
update public.investments set archived_at = now() where idempotency_key = '5f200000-0000-4000-8000-000000000004';
reset role;

-- Every purchase as it was, and each holding's totals (active purchases, as the app counts them).
create table public.upgrade_check_purchases as
  select id, instrument_id, units_scaled, buy_price_scaled, buy_date, archived_at, isin_at_entry, idempotency_key
  from public.investments where user_id = '5f000000-0000-4000-8000-000000000001';
create table public.upgrade_check_holdings as
  select instrument_id, count(*)::int as purchases, sum(units_scaled) as units,
         sum(units_scaled::numeric * buy_price_scaled) as invested_exact
  from public.investments
  where user_id = '5f000000-0000-4000-8000-000000000001' and archived_at is null
  group by instrument_id;
commit;
