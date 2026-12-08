-- Upgrade check for migration 20261208120000, step 2: run after the migration on the database
-- seeded by 20261208120000_seed.sql. Every purchase and every holding's totals (purchases, units,
-- invested) must be exactly as before, with no account, transfer or sale added. Fails (ON_ERROR_STOP) on the first difference.
\set ON_ERROR_STOP on
do $$
begin
  if (select count(*) from public.upgrade_check_purchases) <> 4 then
    raise exception 'upgrade check: the seeded purchases are not all there';
  end if;
  if exists (
    (select id, instrument_id, units_scaled, buy_price_scaled, buy_date, archived_at, isin_at_entry, idempotency_key
       from public.investments where user_id = '5f000000-0000-4000-8000-000000000001'
     except select * from public.upgrade_check_purchases)
    union all
    (select * from public.upgrade_check_purchases
     except select id, instrument_id, units_scaled, buy_price_scaled, buy_date, archived_at, isin_at_entry, idempotency_key
       from public.investments where user_id = '5f000000-0000-4000-8000-000000000001')
  ) then
    raise exception 'upgrade check: a purchase changed';
  end if;
  if exists (
    (select instrument_id, count(*)::int, sum(units_scaled), sum(units_scaled::numeric * buy_price_scaled)
       from public.investments
       where user_id = '5f000000-0000-4000-8000-000000000001' and archived_at is null
       group by instrument_id
     except select * from public.upgrade_check_holdings)
    union all
    (select * from public.upgrade_check_holdings
     except select instrument_id, count(*)::int, sum(units_scaled), sum(units_scaled::numeric * buy_price_scaled)
       from public.investments
       where user_id = '5f000000-0000-4000-8000-000000000001' and archived_at is null
       group by instrument_id)
  ) then
    raise exception 'upgrade check: a holding''s totals changed';
  end if;
  if (select count(*) from public.upgrade_check_holdings) <> 2 then
    raise exception 'upgrade check: expected two holdings';
  end if;
  -- Existing purchases stay unlinked: no account, no transfer, no Investments account, no sales.
  if exists (select 1 from public.investments
             where user_id = '5f000000-0000-4000-8000-000000000001' and (account_id is not null or transaction_id is not null))
     or exists (select 1 from public.transactions where user_id = '5f000000-0000-4000-8000-000000000001')
     or exists (select 1 from public.accounts where user_id = '5f000000-0000-4000-8000-000000000001' and kind = 'investments')
     or exists (select 1 from public.investment_sales where user_id = '5f000000-0000-4000-8000-000000000001') then
    raise exception 'upgrade check: an existing purchase was linked to an account';
  end if;
end;
$$;
drop table public.upgrade_check_purchases, public.upgrade_check_holdings;
