-- pgTAP tests for SIPs on mutual funds (migration 20261209120000, 14.8c). Run with
-- `supabase test db` (CI). Everything is rolled back. Fictional people, funds and amounts.
begin;
create extension if not exists pgtap with schema extensions;

select plan(59);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'asha@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'bala@example.test');

-- Test helpers (SECURITY INVOKER: RLS applies to whoever calls them).
create function public.t_today() returns date language sql stable set search_path = ''
  as $$ select public.user_local_today('11111111-1111-4111-8111-111111111111') $$;
create function public.t_acct(p_name text) returns uuid language sql stable set search_path = ''
  as $$ select a.id from public.accounts as a where a.name = p_name $$;
create function public.t_bal(p_account uuid) returns bigint language sql stable set search_path = ''
  as $$ select a.opening_balance_minor + b.inflow_minor - b.outflow_minor
        from public.accounts as a join public.account_balances as b on b.account_id = a.id where a.id = p_account $$;
create function public.t_sip(p_key uuid) returns public.investment_sips language sql stable set search_path = ''
  as $$ select * from public.investment_sips as s where s.idempotency_key = p_key $$;
-- The SIP date before today / after today for a day of the month (the day of today).
create function public.t_prev() returns date language sql stable set search_path = ''
  as $$ select max(d)::date from pg_catalog.generate_series(public.t_today() - 40, public.t_today() - 1, interval '1 day') as d
        where public.sip_is_occurrence(pg_catalog.date_part('day', public.t_today())::integer, date '2000-01-01', null, d::date) $$;
create function public.t_next() returns date language sql stable set search_path = ''
  as $$ select min(d)::date from pg_catalog.generate_series(public.t_today() + 1, public.t_today() + 40, interval '1 day') as d
        where public.sip_is_occurrence(pg_catalog.date_part('day', public.t_today())::integer, date '2000-01-01', null, d::date) $$;
grant execute on function public.t_today(), public.t_acct(text), public.t_bal(uuid), public.t_sip(uuid), public.t_prev(), public.t_next() to authenticated;

insert into public.instruments (id, source, source_code, isin, symbol, name, kind, last_price_scaled, price_date) values
  ('b8000000-0000-4000-8000-000000000001', 'bse', '590101', null, 'EXSH', 'Example Share Ltd', 'share', 800000, current_date - 1);
insert into public.instruments (id, source, source_code, name, kind, last_price_scaled, price_date, fund_house, scheme_category, scheme_type, plan, payout, sip_eligible) values
  ('b8000000-0000-4000-8000-000000000002', 'amfi', '190101', 'Example Flexi Cap Fund', 'fund', 500000, current_date - 1,
   'Zeta Mutual Fund', 'Equity Scheme - Flexi Cap Fund', 'open', 'direct', 'growth', true),
  ('b8000000-0000-4000-8000-000000000003', 'amfi', '190102', 'Example Equity Series 4', 'fund', 120000, current_date - 1,
   'Zeta Mutual Fund', 'Equity Scheme - Sectoral', 'close', 'regular', 'growth', false),
  ('b8000000-0000-4000-8000-000000000004', 'amfi', '190103', 'Example Interval Fund Plan A', 'fund', 110000, current_date - 1,
   'Zeta Mutual Fund', 'Income', 'interval', 'regular', 'growth', false),
  ('b8000000-0000-4000-8000-000000000005', 'amfi', '190104', 'Example FMP Series 9', 'fund', 105000, current_date - 1,
   'Zeta Mutual Fund', 'Income', 'close', 'regular', 'growth', false),
  ('b8000000-0000-4000-8000-000000000006', 'amfi', '190105', 'Example Nifty ETF', 'fund', 2500000, current_date - 1,
   'Zeta Mutual Fund', 'Other Scheme - Other ETFs', 'open', null, null, false);

-- ------------------------------------------------------------ dates (pure)
select ok(public.sip_is_occurrence(31, '2025-01-31', null, '2025-02-28'), 'day 31 falls on 28 Feb in a short February');
select ok(not public.sip_is_occurrence(31, '2025-01-31', null, '2025-02-27'), '27 Feb is not a day-31 date');
select ok(public.sip_is_occurrence(30, '2024-01-01', null, '2024-02-29'), 'leap year: day 30 falls on 29 Feb');
select ok(not public.sip_is_occurrence(5, '2025-03-06', null, '2025-03-05'), 'nothing before the start date');
select ok(not public.sip_is_occurrence(5, '2025-01-01', '2025-04-30', '2025-05-05'), 'nothing after the end date');
select ok(not public.sip_is_occurrence(null, '2025-01-01', null, '2025-01-05'), 'NULL-safe');

-- ------------------------------------------------------------ structure and privileges
select has_table('public', 'investment_sips', 'investment_sips exists');
select has_table('public', 'investment_sip_skips', 'investment_sip_skips exists');
select ok(not has_table_privilege('authenticated', 'public.investment_sips', 'DELETE'), 'SIPs are removed only by stop_investment_sip');
select ok(not has_column_privilege('authenticated', 'public.investment_sips', 'day_of_month', 'UPDATE')
          and not has_column_privilege('authenticated', 'public.investment_sips', 'start_date', 'UPDATE')
          and not has_column_privilege('authenticated', 'public.investment_sips', 'instrument_id', 'UPDATE'),
  'the fund, day and start date are never updated');
select ok(not has_column_privilege('authenticated', 'public.investments', 'sip_id', 'UPDATE')
          and not has_column_privilege('authenticated', 'public.investments', 'sip_date', 'UPDATE'),
  'a purchase''s instalment link never changes');
select ok(not has_table_privilege('anon', 'public.investment_sips', 'SELECT')
          and not has_table_privilege('anon', 'public.investment_sip_skips', 'SELECT'), 'anon cannot read SIPs or skips');
select ok(not has_function_privilege('anon', 'public.stop_investment_sip(uuid)', 'EXECUTE'), 'anon cannot stop an SIP');
select ok(not has_function_privilege('authenticated', 'public.investment_sips_resumed()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.investments_sip_validate()', 'EXECUTE'), 'clients cannot call the triggers');

-- ------------------------------------------------------------ as A: fund search
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;
select results_eq(
  $$ select source_code from public.search_sip_funds('example') $$,
  $$ values ('190101'::text) $$,
  'the SIP search leaves out closed-ended, interval, FMP and ETF schemes (and shares)');
select results_eq(
  $$ select source_code from public.search_sip_funds('zeta flexi') $$,
  $$ values ('190101'::text) $$,
  'the fund house counts as name words');
select throws_ok(
  $$ insert into public.investment_sips (instrument_id, amount_minor, day_of_month, start_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000003', 500000, 5, public.t_today(), 'd1000000-0000-4000-8000-000000000005') $$,
  'FC083', NULL, 'no SIP on a closed-ended scheme');
reset role;

-- ------------------------------------------------------------ as A: set up
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;

insert into public.accounts (kind, bank_type, name, currency, opening_balance_minor, opening_balance_date) values
  ('bank', 'savings', 'HDFC Bank', 'INR', 10000000, public.t_today() - 200),
  ('bank', 'savings', 'Old bank', 'INR', 0, public.t_today() - 200);
update public.accounts set archived_at = now() where name = 'Old bank';

select throws_ok(
  $$ insert into public.investment_sips (instrument_id, amount_minor, day_of_month, start_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000001', 500000, 5, public.t_today(), 'd1000000-0000-4000-8000-000000000001') $$,
  'FC083', NULL, 'an SIP is only for a mutual fund');
select throws_ok(
  $$ insert into public.investment_sips (instrument_id, amount_minor, day_of_month, start_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 500000, 5, public.t_today() - 1, 'd1000000-0000-4000-8000-000000000002') $$,
  'FC084', NULL, 'the first instalment can''t be in the past');
select throws_ok(
  $$ insert into public.investment_sips (instrument_id, amount_minor, day_of_month, start_date, account_id, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 500000, 5, public.t_today(), public.t_acct('Old bank'), 'd1000000-0000-4000-8000-000000000003') $$,
  'FC001', NULL, 'an archived account can''t pay an SIP');
select throws_ok(
  $$ insert into public.investment_sips (instrument_id, amount_minor, day_of_month, start_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 500000, 32, public.t_today(), 'd1000000-0000-4000-8000-000000000004') $$,
  '23514', NULL, 'the day is 1 to 31');
select lives_ok(
  $$ insert into public.investment_sips (instrument_id, amount_minor, day_of_month, start_date, account_id, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 500000, 10, public.t_today() + 3, public.t_acct('HDFC Bank'), 'd1000000-0000-4000-8000-000000000010') $$,
  'A sets up a ₹5,000 SIP on the 10th from HDFC');
select throws_ok(
  $$ update public.investment_sips set day_of_month = 11 where idempotency_key = 'd1000000-0000-4000-8000-000000000010' $$,
  '42501', NULL, 'the day can''t be changed');
select lives_ok(
  $$ update public.investment_sips set amount_minor = 600000 where idempotency_key = 'd1000000-0000-4000-8000-000000000010' $$,
  'the amount can be changed');

-- ------------------------------------------------------------ a running SIP (set up earlier: made as the owner)
reset role;
alter table public.investment_sips disable trigger investment_sips_validate;
insert into public.investment_sips (id, user_id, instrument_id, amount_minor, day_of_month, start_date, account_id, idempotency_key) values
  ('5a000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'b8000000-0000-4000-8000-000000000002', 50000,
   pg_catalog.date_part('day', public.t_today())::smallint, public.t_today() - 100,
   (select id from public.accounts where name = 'HDFC Bank'), 'd1000000-0000-4000-8000-000000000020'),
  ('5a000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'b8000000-0000-4000-8000-000000000002', 50000,
   pg_catalog.date_part('day', public.t_today())::smallint, public.t_today() - 100, null, 'd1000000-0000-4000-8000-000000000021');
update public.investment_sips set paused_on = public.t_today() - 40 where id = '5a000000-0000-4000-8000-000000000002';
alter table public.investment_sips enable trigger investment_sips_validate;
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;

-- record today's instalment: 100 units at ₹5, paid from HDFC
select lives_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, account_id, sip_id, sip_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 1000000, 50000, public.t_today(), public.t_acct('HDFC Bank'),
             '5a000000-0000-4000-8000-000000000001', public.t_today(), 'e1000000-0000-4000-8000-000000000001') $$,
  'A records today''s instalment');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9950000::bigint, 'HDFC goes down by ₹500');
select is((select count(*)::integer from public.investments where instrument_id = 'b8000000-0000-4000-8000-000000000002'), 1,
  'A did not hold the fund: the first recorded instalment is the holding''s first purchase');
select results_eq(
  $$ select t.type, t.note from public.transactions as t
     where t.id = (select i.transaction_id from public.investments as i where i.idempotency_key = 'e1000000-0000-4000-8000-000000000001') $$,
  $$ values ('transfer'::text, 'SIP · Example Flexi Cap Fund'::text) $$,
  'the instalment is a transfer to Investments: "SIP · <fund>"');
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, sip_id, sip_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 1000000, 50000, public.t_today(), '5a000000-0000-4000-8000-000000000001', public.t_today(),
             'e1000000-0000-4000-8000-000000000002') $$,
  'FC086', NULL, 'an instalment is recorded once');
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, sip_id, sip_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 1000000, 50000, public.t_today(), '5a000000-0000-4000-8000-000000000001', public.t_next(),
             'e1000000-0000-4000-8000-000000000003') $$,
  'FC085', NULL, 'a future instalment can''t be recorded yet');
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, sip_id, sip_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 1000000, 50000, public.t_today(), '5a000000-0000-4000-8000-000000000001', public.t_today() - 3,
             'e1000000-0000-4000-8000-000000000004') $$,
  'FC085', NULL, 'a day that is not an SIP date can''t be recorded');
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, sip_id, sip_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000001', 1000000, 50000, public.t_today(), '5a000000-0000-4000-8000-000000000001', public.t_prev(),
             'e1000000-0000-4000-8000-000000000005') $$,
  'FC085', NULL, 'an instalment is a purchase of the SIP''s fund');

-- skip the missed one, undo, record it late
select lives_ok(
  $$ insert into public.investment_sip_skips (sip_id, occurrence_date, idempotency_key)
     values ('5a000000-0000-4000-8000-000000000001', public.t_prev(), 'f1000000-0000-4000-8000-000000000001') $$,
  'A skips last month''s missed instalment');
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, sip_id, sip_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 1000000, 50000, public.t_today(), '5a000000-0000-4000-8000-000000000001', public.t_prev(),
             'e1000000-0000-4000-8000-000000000006') $$,
  'FC085', NULL, 'a skipped instalment can''t be recorded');
select throws_ok(
  $$ insert into public.investment_sip_skips (sip_id, occurrence_date, idempotency_key)
     values ('5a000000-0000-4000-8000-000000000001', public.t_today(), 'f1000000-0000-4000-8000-000000000002') $$,
  'FC086', NULL, 'a recorded instalment can''t be skipped');
select lives_ok(
  $$ delete from public.investment_sip_skips where idempotency_key = 'f1000000-0000-4000-8000-000000000001' $$, 'A undoes the skip');
select lives_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, account_id, sip_id, sip_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 1000000, 50000, public.t_prev(), public.t_acct('HDFC Bank'),
             '5a000000-0000-4000-8000-000000000001', public.t_prev(), 'e1000000-0000-4000-8000-000000000007') $$,
  'then records it late');

-- editing and deleting the purchase
select lives_ok(
  $$ update public.investments set units_scaled = 990000, buy_price_scaled = 50505 where idempotency_key = 'e1000000-0000-4000-8000-000000000001' $$,
  'A edits today''s instalment (units from the SMS)');
select results_eq(
  $$ select t.note, t.amount_minor from public.transactions as t
     where t.id = (select i.transaction_id from public.investments as i where i.idempotency_key = 'e1000000-0000-4000-8000-000000000001') $$,
  $$ values ('SIP · Example Flexi Cap Fund'::text, 50000::bigint) $$,
  'the new transfer keeps the SIP note (99 × ₹5.0505 = ₹500)');
select throws_ok(
  $$ update public.investments set sip_date = public.t_prev() where idempotency_key = 'e1000000-0000-4000-8000-000000000001' $$,
  '42501', NULL, 'the instalment a purchase records can''t change');
select lives_ok(
  $$ select public.delete_investment_purchase((select id from public.investments where idempotency_key = 'e1000000-0000-4000-8000-000000000001')) $$,
  'A deletes today''s instalment');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9950000::bigint, 'HDFC gets that ₹500 back (the late one stays)');
select lives_ok(
  $$ insert into public.investment_sip_skips (sip_id, occurrence_date, reason, idempotency_key)
     values ('5a000000-0000-4000-8000-000000000001', public.t_today(), 'Short this month', 'f1000000-0000-4000-8000-000000000003') $$,
  'today''s instalment is due again: A skips it');

-- end date, pause, stop
select throws_ok(
  $$ update public.investment_sips set end_date = public.t_prev() - 1 where id = '5a000000-0000-4000-8000-000000000001' $$,
  'FC022', NULL, 'the end date can''t cut off an instalment already handled');
select lives_ok(
  $$ update public.investment_sips set paused_on = date '2000-01-01' where id = '5a000000-0000-4000-8000-000000000001' $$, 'A pauses the SIP');
select is((public.t_sip('d1000000-0000-4000-8000-000000000020')).paused_on, public.t_today(), 'paused from today, whatever the client sent');
select is(public.stop_investment_sip('5a000000-0000-4000-8000-000000000001'), 'stopped', 'an SIP with purchases is stopped');
select is((public.t_sip('d1000000-0000-4000-8000-000000000020')).end_date, public.t_today(), 'it ends today');
select is(public.stop_investment_sip((public.t_sip('d1000000-0000-4000-8000-000000000010')).id), 'deleted', 'an SIP with no purchase is deleted');
select is((select count(*)::integer from public.investment_sips where idempotency_key = 'd1000000-0000-4000-8000-000000000010'), 0, 'and is gone');

-- resume: the instalments that fell while paused are skipped
select lives_ok(
  $$ update public.investment_sips set paused_on = null where id = '5a000000-0000-4000-8000-000000000002' $$, 'A resumes the paused SIP');
select results_eq(
  $$ select s.occurrence_date, s.reason from public.investment_sip_skips as s where s.sip_id = '5a000000-0000-4000-8000-000000000002' order by 1 $$,
  $$ select d::date, 'Paused'::text from pg_catalog.generate_series(public.t_today() - 40, public.t_today(), interval '1 day') as d
     where public.sip_is_occurrence(pg_catalog.date_part('day', public.t_today())::integer, public.t_today() - 100, null, d::date) order by 1 $$,
  'each instalment from the pause to today is skipped as "Paused"');

-- ------------------------------------------------------------ as B: no access to A's
select set_config('request.jwt.claims', '{"sub": "22222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is((select count(*)::integer from public.investment_sips), 0, 'B sees none of A''s SIPs');
select is((select count(*)::integer from public.investment_sip_skips), 0, 'B sees none of A''s skips');
select is_empty(
  $$ update public.investment_sips set amount_minor = 1 where id = '5a000000-0000-4000-8000-000000000002' returning id $$,
  'B cannot change A''s SIP');
select is_empty($$ delete from public.investment_sip_skips returning id $$, 'B cannot undo A''s skips');
select throws_ok(
  $$ insert into public.investments (instrument_id, units_scaled, buy_price_scaled, buy_date, sip_id, sip_date, idempotency_key)
     values ('b8000000-0000-4000-8000-000000000002', 1000000, 50000, public.t_today(), '5a000000-0000-4000-8000-000000000002', public.t_today(),
             'e2000000-0000-4000-8000-000000000001') $$,
  'FC008', NULL, 'B cannot record an instalment of A''s SIP');
select throws_ok($$ select public.stop_investment_sip('5a000000-0000-4000-8000-000000000002') $$, 'FC008', NULL, 'B cannot stop A''s SIP');

-- ------------------------------------------------------------ deleting the person
reset role;
delete from auth.users where id = '11111111-1111-4111-8111-111111111111';
select is((select count(*)::integer from public.investment_sips where user_id = '11111111-1111-4111-8111-111111111111')
          + (select count(*)::integer from public.investment_sip_skips where user_id = '11111111-1111-4111-8111-111111111111'),
  0, 'deleting A removes their SIPs and skips');

select * from finish();
rollback;
