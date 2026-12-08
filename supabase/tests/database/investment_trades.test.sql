-- pgTAP tests for buys paid from an account and sells (migration 20261208120000, 14.8b). Run with
-- `supabase test db` (CI). Everything is rolled back. Fictional people, instruments and amounts.
begin;
create extension if not exists pgtap with schema extensions;

select plan(58);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'asha@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'bala@example.test');

-- Test helpers (SECURITY INVOKER: RLS applies to whoever calls them).
create function public.t_today() returns date language sql stable set search_path = ''
  as $$ select public.user_local_today((select auth.uid())) $$;
create function public.t_acct(p_name text) returns uuid language sql stable set search_path = ''
  as $$ select a.id from public.accounts as a where a.name = p_name $$;
create function public.t_bal(p_account uuid) returns bigint language sql stable set search_path = ''
  as $$ select a.opening_balance_minor + b.inflow_minor - b.outflow_minor
        from public.accounts as a join public.account_balances as b on b.account_id = a.id where a.id = p_account $$;
create function public.t_buy(p_key uuid) returns public.investments language sql stable set search_path = ''
  as $$ select * from public.investments as i where i.idempotency_key = p_key $$;
create function public.t_sale(p_key uuid) returns public.investment_sales language sql stable set search_path = ''
  as $$ select * from public.investment_sales as s where s.idempotency_key = p_key $$;
create function public.t_spent() returns bigint language sql stable set search_path = ''
  as $$ select coalesce(sum(s.expense_minor), 0)::bigint from public.transaction_summary(public.t_today() - 60, public.t_today()) as s $$;
create function public.t_earned() returns bigint language sql stable set search_path = ''
  as $$ select coalesce(sum(s.income_minor), 0)::bigint from public.transaction_summary(public.t_today() - 60, public.t_today()) as s $$;
grant execute on function public.t_today(), public.t_acct(text), public.t_bal(uuid), public.t_buy(uuid), public.t_sale(uuid),
  public.t_spent(), public.t_earned() to authenticated;

insert into public.instruments (id, source, source_code, isin, symbol, name, kind, last_price_scaled, price_date) values
  ('b7000000-0000-4000-8000-000000000001', 'bse', '590001', null, 'IDBX', 'Example IDB Bank Ltd', 'share', 800000, current_date - 1),
  ('b7000000-0000-4000-8000-000000000002', 'amfi', '190001', null, null, 'Example Flexi Cap Fund', 'fund', 523456, current_date - 1);

-- ------------------------------------------------------------ structure and privileges
select has_table('public', 'investment_sales', 'investment_sales exists');
select ok(not has_table_privilege('authenticated', 'public.investments', 'DELETE')
          and not has_table_privilege('authenticated', 'public.investment_sales', 'DELETE'),
  'purchases and sales are deleted only through their functions');
select ok(not has_column_privilege('authenticated', 'public.investments', 'transaction_id', 'INSERT')
          and not has_column_privilege('authenticated', 'public.investments', 'transaction_id', 'UPDATE')
          and not has_column_privilege('authenticated', 'public.investment_sales', 'transaction_id', 'INSERT')
          and not has_column_privilege('authenticated', 'public.investment_sales', 'transaction_id', 'UPDATE'),
  'clients never set the linked transfer');
select ok(not has_table_privilege('anon', 'public.investment_sales', 'SELECT'), 'anon cannot read sales');
select ok(not has_function_privilege('authenticated', 'public.investment_transfer_sync()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.investment_units_guard()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.transactions_investments_guard()', 'EXECUTE'),
  'clients cannot call the triggers');
select ok(not has_function_privilege('anon', 'public.delete_investment_purchase(uuid)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.delete_investment_sale(uuid)', 'EXECUTE'), 'anon cannot delete');

-- ------------------------------------------------------------ as A
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;

insert into public.accounts (kind, bank_type, name, currency, opening_balance_minor, opening_balance_date) values
  ('bank', 'savings', 'HDFC Bank', 'INR', 10000000, public.t_today() - 30),
  ('bank', 'savings', 'SBI', 'INR', 0, public.t_today() - 30),
  ('bank', 'savings', 'Old bank', 'INR', 0, public.t_today() - 30),
  ('bank', 'savings', 'New bank', 'INR', 0, public.t_today() - 2);
update public.accounts set archived_at = now() where name = 'Old bank';

-- buy paid from an account
select lives_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, account_id, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 2000000, 755000, public.t_today() - 10, public.t_acct('HDFC Bank'),
             'c1000000-0000-4000-8000-000000000001') $$,
  'A buys 200 IDBX at ₹75.50, paid from HDFC');
select is(public.t_bal(public.t_acct('HDFC Bank')), 8490000::bigint, 'HDFC goes down by ₹15,100');
select results_eq(
  $$ select a.kind, a.name, a.currency, a.opening_balance_minor, a.opening_balance_date from public.accounts as a where a.kind = 'investments' $$,
  $$ values ('investments'::text, 'Investments'::text, 'INR'::text, 0::bigint, date '1970-01-01') $$,
  'the first linked buy makes one Investments account');
select is(public.t_bal(public.t_acct('Investments')), 1510000::bigint, 'Investments holds ₹15,100 at cost');
select results_eq(
  $$ select t.type, t.amount_minor, t.account_id, t.counter_account_id, t.occurred_on, t.note
     from public.transactions as t where t.id = (public.t_buy('c1000000-0000-4000-8000-000000000001')).transaction_id $$,
  $$ select 'transfer'::text, 1510000::bigint, public.t_acct('HDFC Bank'), public.t_acct('Investments'), public.t_today() - 10, 'Bought 200 IDBX'::text $$,
  'the buy is a transfer from HDFC to Investments: "Bought 200 IDBX"');
select is(public.t_spent(), 0::bigint, 'a buy is not spending');
select is(public.t_earned(), 0::bigint, 'a buy is not income');

-- "Already own this"
select lives_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 1000000, 600000, '2020-01-01', 'c1000000-0000-4000-8000-000000000002') $$,
  'A adds 100 IDBX bought earlier (no account)');
select is((public.t_buy('c1000000-0000-4000-8000-000000000002')).transaction_id, null, 'no transfer for a holding bought earlier');
select is(public.t_bal(public.t_acct('HDFC Bank')), 8490000::bigint, 'HDFC unchanged by "Already own this"');
select is((select count(*)::int from public.accounts where kind = 'investments'), 1, 'still one Investments account');

-- refusals on a buy
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, account_id, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 10000, 755000, public.t_today(), public.t_acct('Old bank'), 'c1000000-0000-4000-8000-000000000003') $$,
  'FC001', null, 'an archived account can''t pay for a new buy');
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, account_id, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 10000, 755000, public.t_today() - 10, public.t_acct('New bank'), 'c1000000-0000-4000-8000-000000000004') $$,
  'FC039', null, 'a buy dated before the account''s opening balance is refused');
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, account_id, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 10000, 755000, public.t_today(), public.t_acct('Investments'), 'c1000000-0000-4000-8000-000000000005') $$,
  'FC038', null, 'the Investments account can''t pay for a buy');
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, transaction_id, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 10000, 755000, public.t_today(), (select id from public.transactions limit 1), 'c1000000-0000-4000-8000-000000000006') $$,
  '42501', null, 'a client can''t set the transfer');
select lives_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, account_id, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 50000, 0, public.t_today(), public.t_acct('HDFC Bank'), 'c1000000-0000-4000-8000-000000000007') $$,
  'bonus units (price 0) with an account are saved');
select results_eq(
  $$ select account_id, transaction_id from public.investments where idempotency_key = 'c1000000-0000-4000-8000-000000000007' $$,
  $$ values (null::uuid, null::uuid) $$,
  'with no money moved they get no account and no transfer');

-- the Investments account and its entries change only from Investments
select throws_ok(
  $$ update public.transactions set voided_at = now(), void_reason = 'x', void_idempotency_key = gen_random_uuid()
     where id = (public.t_buy('c1000000-0000-4000-8000-000000000001')).transaction_id $$,
  'FC082', null, 'a buy''s transfer can''t be voided from Activity');
select throws_ok(
  $$ insert into public.transactions (type, amount_minor, currency, account_id, counter_account_id, occurred_on, idempotency_key)
     values ('transfer', 100, 'INR', public.t_acct('HDFC Bank'), public.t_acct('Investments'), public.t_today(), gen_random_uuid()) $$,
  'FC082', null, 'no transfer to Investments except from Investments');
select throws_ok(
  $$ update public.accounts set name = 'Mine' where kind = 'investments' $$,
  'FC082', null, 'the Investments account can''t be changed');
select throws_ok(
  $$ insert into public.accounts (kind, name, currency, opening_balance_minor, opening_balance_date) values ('investments', 'X', 'INR', 0, '1970-01-01') $$,
  'FC082', null, 'a client can''t make an Investments account');

-- sell part, into an account
select lives_ok(
  $$ insert into public.investment_sales (instrument_id, units_scaled, price_scaled, sold_on, account_id, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 500000, 900000, public.t_today() - 1, public.t_acct('SBI'), 'c2000000-0000-4000-8000-000000000001') $$,
  'A sells 50 IDBX at ₹90 into SBI');
select is(public.t_bal(public.t_acct('SBI')), 450000::bigint, 'SBI goes up by ₹4,500');
select results_eq(
  $$ select t.type, t.amount_minor, t.account_id, t.counter_account_id, t.note
     from public.transactions as t where t.id = (public.t_sale('c2000000-0000-4000-8000-000000000001')).transaction_id $$,
  $$ select 'transfer'::text, 450000::bigint, public.t_acct('Investments'), public.t_acct('SBI'), 'Sold 50 IDBX'::text $$,
  'the sale is a transfer from Investments to SBI: "Sold 50 IDBX"');
select is(public.t_earned(), 0::bigint, 'a sale is not income');
select is(public.t_spent(), 0::bigint, 'a sale is not spending');
select is(
  (select sum(units_scaled) from public.investments where instrument_id = 'b7000000-0000-4000-8000-000000000001' and archived_at is null)
  - (select sum(units_scaled) from public.investment_sales where instrument_id = 'b7000000-0000-4000-8000-000000000001'),
  2550000::numeric, '255 units left (200 + 100 + 5 bonus − 50)');

-- sell with "Don't add to any account"
select lives_ok(
  $$ insert into public.investment_sales (instrument_id, units_scaled, price_scaled, sold_on, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 100000, 900000, public.t_today(), 'c2000000-0000-4000-8000-000000000002') $$,
  'A sells 10 IDBX without an account');
select is((public.t_sale('c2000000-0000-4000-8000-000000000002')).transaction_id, null, 'no transfer for a sale to no account');
select is(public.t_bal(public.t_acct('SBI')), 450000::bigint, 'SBI unchanged');

-- never more than held
select throws_ok(
  $$ insert into public.investment_sales (instrument_id, units_scaled, price_scaled, sold_on, account_id, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 2450001, 900000, public.t_today(), public.t_acct('SBI'), 'c2000000-0000-4000-8000-000000000003') $$,
  'FC081', null, 'selling more units than held is refused');
select is(public.t_bal(public.t_acct('SBI')), 450000::bigint, 'and nothing was posted');
select throws_ok(
  $$ insert into public.investment_sales (instrument_id, units_scaled, price_scaled, sold_on, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000002', 10000, 523456, public.t_today(), 'c2000000-0000-4000-8000-000000000004') $$,
  'FC081', null, 'selling a fund not held is refused');
select throws_ok(
  $$ insert into public.investment_sales (instrument_id, units_scaled, price_scaled, sold_on, idempotency_key)
     values ('b7000000-0000-4000-8000-000000000001', 1000000, 900000, '2019-12-31', 'c2000000-0000-4000-8000-000000000005') $$,
  'FC081', null, 'selling before the units were bought is refused');
select throws_ok(
  $$ update public.investments set archived_at = now()
     where idempotency_key in ('c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002') $$,
  'FC081', null, 'archiving a purchase whose units were sold is refused');
select throws_ok(
  $$ update public.investment_sales set units_scaled = 3000000 where idempotency_key = 'c2000000-0000-4000-8000-000000000001' $$,
  'FC081', null, 'editing a sale above the units held is refused');

-- edit a buy: the transfer follows
select lives_ok(
  $$ update public.investments set units_scaled = 1000000 where idempotency_key = 'c1000000-0000-4000-8000-000000000001' $$,
  'A changes the HDFC buy to 100 units');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9245000::bigint, 'HDFC now down by ₹7,550 only');
select results_eq(
  $$ select t.amount_minor, o.voided_at is not null, o.amount_minor
     from public.transactions as t join public.transactions as o on o.id = t.replaces_id
     where t.id = (public.t_buy('c1000000-0000-4000-8000-000000000001')).transaction_id and t.voided_at is null $$,
  $$ values (755000::bigint, true, 1510000::bigint) $$,
  'the old transfer is voided and the new one replaces it');
select lives_ok(
  $$ update public.investments set account_id = null where idempotency_key = 'c1000000-0000-4000-8000-000000000001' $$,
  'A switches the buy to "Already own this"');
select is(public.t_bal(public.t_acct('HDFC Bank')), 10000000::bigint, 'HDFC is back to its opening balance');

-- delete a sale and a buy: their transfers go
select lives_ok($$ select public.delete_investment_sale((public.t_sale('c2000000-0000-4000-8000-000000000001')).id) $$, 'A deletes the SBI sale');
select is(public.t_bal(public.t_acct('SBI')), 0::bigint, 'SBI is back to 0');
update public.investments set account_id = public.t_acct('HDFC Bank') where idempotency_key = 'c1000000-0000-4000-8000-000000000001';
select is(public.t_bal(public.t_acct('HDFC Bank')), 9245000::bigint, 'linked to HDFC again');
select lives_ok($$ select public.delete_investment_purchase((public.t_buy('c1000000-0000-4000-8000-000000000001')).id) $$, 'A deletes the HDFC buy');
select is(public.t_bal(public.t_acct('HDFC Bank')), 10000000::bigint, 'its transfer is removed: HDFC back to its opening balance');
select is((select count(*)::int from public.transactions where voided_at is null), 0, 'no live transfer is left');
select throws_ok(
  $$ select public.delete_investment_purchase((public.t_buy('c1000000-0000-4000-8000-000000000002')).id) $$,
  'FC081', null, 'deleting a purchase whose units were sold is refused');

-- ------------------------------------------------------------ as B
select set_config('test.a_sale', (public.t_sale('c2000000-0000-4000-8000-000000000002')).id::text, true);
select set_config('request.jwt.claims', '{"sub": "22222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is((select count(*)::int from public.investment_sales), 0, 'B cannot see A''s sales');
select throws_ok(
  $$ select public.delete_investment_sale(current_setting('test.a_sale')::uuid) $$,
  'FC008', null, 'B cannot delete A''s sale');
select throws_ok(
  $$ insert into public.investment_sales (user_id, instrument_id, units_scaled, price_scaled, sold_on, idempotency_key)
     values ('11111111-1111-4111-8111-111111111111', 'b7000000-0000-4000-8000-000000000001', 1, 1, current_date - 5, 'c3000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'B cannot add a sale for A');

-- ------------------------------------------------------------ deleting the person cascades
reset role;
delete from auth.users where id = '11111111-1111-4111-8111-111111111111';
select ok(
  not exists (select 1 from public.investments where user_id = '11111111-1111-4111-8111-111111111111')
  and not exists (select 1 from public.investment_sales where user_id = '11111111-1111-4111-8111-111111111111')
  and not exists (select 1 from public.accounts where user_id = '11111111-1111-4111-8111-111111111111')
  and not exists (select 1 from public.transactions where user_id = '11111111-1111-4111-8111-111111111111'),
  'deleting A removes A''s purchases, sales, accounts and transfers');

select * from finish();
rollback;
