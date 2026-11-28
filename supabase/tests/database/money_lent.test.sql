-- pgTAP tests for money lent (migration 20261129120000_money_lent.sql). Run with
-- `supabase test db` (CI). Everything is rolled back. Fictional people and amounts only.
begin;
create extension if not exists pgtap with schema extensions;

select plan(119);

-- Users A (Asia/Kolkata, the default) and B.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'asha@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'bala@example.test');

-- Test helpers (SECURITY INVOKER: RLS applies to whoever calls them).
create function public.t_today() returns date language sql stable set search_path = ''
  as $$ select public.user_local_today((select auth.uid())) $$;
create function public.t_acct(p_name text) returns uuid language sql stable set search_path = ''
  as $$ select a.id from public.accounts as a where a.name = p_name and a.kind in ('bank', 'cash', 'other') $$;
create function public.t_bal(p_account uuid) returns bigint language sql stable set search_path = ''
  as $$ select a.opening_balance_minor + b.inflow_minor - b.outflow_minor
        from public.accounts as a join public.account_balances as b on b.account_id = a.id where a.id = p_account $$;
create function public.t_lending(p_key uuid) returns uuid language sql stable set search_path = ''
  as $$ select l.id from public.lendings as l where l.idempotency_key = p_key $$;
create function public.t_lent_acct(p_key uuid) returns uuid language sql stable set search_path = ''
  as $$ select l.account_id from public.lendings as l where l.idempotency_key = p_key $$;
create function public.t_event(p_key uuid) returns uuid language sql stable set search_path = ''
  as $$ select e.id from public.lending_events as e where e.idempotency_key = p_key $$;
create function public.t_owed(p_key uuid) returns bigint language sql stable set search_path = ''
  as $$ select p.owed_minor from public.lending_progress as p join public.lendings as l on l.id = p.lending_id where l.idempotency_key = p_key $$;
create function public.t_status(p_key uuid) returns text language sql stable set search_path = ''
  as $$ select p.status from public.lending_progress as p join public.lendings as l on l.id = p.lending_id where l.idempotency_key = p_key $$;
create function public.t_spent() returns bigint language sql stable set search_path = ''
  as $$ select coalesce(sum(s.expense_minor), 0)::bigint from public.transaction_summary(public.t_today() - 60, public.t_today()) as s $$;
create function public.t_earned() returns bigint language sql stable set search_path = ''
  as $$ select coalesce(sum(s.income_minor), 0)::bigint from public.transaction_summary(public.t_today() - 60, public.t_today()) as s $$;
grant execute on function public.t_today(), public.t_acct(text), public.t_bal(uuid), public.t_lending(uuid), public.t_lent_acct(uuid),
  public.t_event(uuid), public.t_owed(uuid), public.t_status(uuid), public.t_spent(), public.t_earned() to authenticated;

-- ------------------------------------------------------------ structure and privileges
select has_table('public', 'lendings', 'lendings exists');
select has_table('public', 'lending_events', 'lending_events exists');
select has_view('public', 'lending_progress', 'lending_progress exists');
select ok((select relrowsecurity from pg_class where oid = 'public.lendings'::regclass)
          and (select relrowsecurity from pg_class where oid = 'public.lending_events'::regclass), 'RLS is on for both tables');
select policies_are('public', 'lendings', array['lendings_select_own', 'lendings_insert_own', 'lendings_update_own'],
  'lendings: own-row select, insert and update only (no delete)');
select policies_are('public', 'lending_events', array['lending_events_select_own', 'lending_events_insert_own', 'lending_events_update_own'],
  'lending_events: own-row select, insert and update only (no delete)');
select ok((select reloptions @> array['security_invoker=true'] from pg_class where oid = 'public.lending_progress'::regclass),
  'lending_progress runs with the caller''s rights');
select ok(not has_table_privilege('anon', 'public.lendings', 'SELECT') and not has_table_privilege('anon', 'public.lending_events', 'SELECT')
          and not has_table_privilege('anon', 'public.lending_progress', 'SELECT'), 'anon reads nothing');
select ok(not has_table_privilege('authenticated', 'public.lendings', 'DELETE')
          and not has_table_privilege('authenticated', 'public.lending_events', 'DELETE'), 'clients cannot delete');
select ok(not has_column_privilege('authenticated', 'public.lendings', 'user_id', 'INSERT')
          and not has_column_privilege('authenticated', 'public.lending_events', 'user_id', 'INSERT'), 'clients cannot choose an owner');

-- No helper functions: the only Money lent functions a client can call are the eight below
-- (this file's own t_ test helpers are left out; they are rolled back).
select hasnt_function('public', 'lending_void_entry', 'no lending_void_entry helper');
select hasnt_function('public', 'lending_money_account', 'no lending_money_account helper');
select hasnt_function('public', 'lending_account_balance', 'no lending_account_balance helper');
select hasnt_function('public', 'lending_write_on', 'no lending_write_on helper');
select results_eq(
  $$ select (p.proname::text collate "default") from pg_proc as p
     where p.pronamespace = 'public'::regnamespace and (p.proname::text collate "default") ~ '(lend|lent)' and (p.proname::text collate "default") !~ '^t_'
       and has_function_privilege('authenticated', p.oid, 'EXECUTE')
     order by 1 $$,
  $$ values ('edit_lending_money'), ('edit_lent_receipt'), ('lend_money'), ('receive_lent_money'), ('remove_lending'),
            ('update_lending'), ('void_lending_event'), ('write_off_lending') $$,
  'authenticated can call exactly the eight Money lent functions');
select ok(not exists (
  select 1 from pg_proc as p
  where p.pronamespace = 'public'::regnamespace and (p.proname::text collate "default") ~ '(lend|lent)' and (p.proname::text collate "default") !~ '^t_' and has_function_privilege('anon', p.oid, 'EXECUTE')
), 'anon can call none of them');
select ok(not has_function_privilege('authenticated', 'public.transactions_lent_guard()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.accounts_lent_guard()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.lendings_guard()', 'EXECUTE'), 'clients cannot call the guards');
select results_eq(
  $$ select bool_and(not p.prosecdef) from pg_proc as p
     where p.pronamespace = 'public'::regnamespace and p.proname in
       ('lend_money', 'update_lending', 'edit_lending_money', 'receive_lent_money', 'edit_lent_receipt', 'write_off_lending',
        'void_lending_event', 'remove_lending') $$,
  $$ values (true) $$,
  'every Money lent function is security invoker (RLS applies)');

-- ------------------------------------------------------------ as A: accounts
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;

insert into public.accounts (kind, bank_type, name, currency, opening_balance_minor, opening_balance_date) values
  ('bank', 'savings', 'HDFC Bank', 'INR', 10000000, public.t_today() - 30),
  ('bank', 'savings', 'SBI', 'INR', 0, public.t_today() - 5);
insert into public.accounts (kind, name, currency, opening_balance_minor, opening_balance_date) values
  ('cash', 'Cash in hand', 'INR', 5000, public.t_today() - 30);

-- ------------------------------------------------------------ lend_money
select lives_ok(
  $$ select public.lend_money('a1000000-0000-4000-8000-000000000001', ' Rahul ', 500000, public.t_acct('HDFC Bank'),
                              public.t_today() - 1, public.t_today() + 16, 'Trip') $$,
  'A lends Rahul ₹5,000 from HDFC yesterday, back in 16 days');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9500000::bigint, 'HDFC drops by ₹5,000');
select results_eq(
  $$ select a.kind, a.name, a.opening_balance_minor, a.opening_balance_date, a.last4 is null and a.institution is null
     from public.accounts as a where a.id = public.t_lent_acct('a1000000-0000-4000-8000-000000000001') $$,
  $$ values ('lent'::text, 'Rahul'::text, 0::bigint, date '1970-01-01', true) $$,
  'a lent account named after the person opens at 0 on 1970-01-01 with no number');
select is(public.t_bal(public.t_lent_acct('a1000000-0000-4000-8000-000000000001')), 500000::bigint, 'the lent account holds ₹5,000 owed');
select is(public.t_spent(), 0::bigint, 'lending is not an expense');
select is(public.t_earned(), 0::bigint, 'lending is not income');
select results_eq(
  $$ select p.person, p.note, p.lent_minor, p.received_minor, p.owed_minor, p.status, p.lent_on = public.t_today() - 1,
            p.expected_on = public.t_today() + 16, p.from_account_id = public.t_acct('HDFC Bank')
     from public.lending_progress as p $$,
  $$ values ('Rahul'::text, 'Trip'::text, 500000::bigint, 0::bigint, 500000::bigint, 'open'::text, true, true, true) $$,
  'lending_progress shows person, note, amounts, status and dates');
select is(
  (select (public.lend_money('a1000000-0000-4000-8000-000000000001', 'Rahul', 500000, public.t_acct('HDFC Bank'),
                             public.t_today() - 1, public.t_today() + 16, 'Trip')).id),
  public.t_lending('a1000000-0000-4000-8000-000000000001'), 'a retry with the same key returns the same lending');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9500000::bigint, 'and lends nothing more');
select throws_ok($$ select public.lend_money('a1000000-0000-4000-8000-000000000001', 'Rahul', 600000, public.t_acct('HDFC Bank'), public.t_today() - 1) $$,
  'FC007', null, 'the same key for a different lending is refused');

-- Validation
select throws_ok($$ select public.lend_money(gen_random_uuid(), 'Rahul 2', 1000, public.t_acct('HDFC Bank'), public.t_today()) $$,
  '23514', null, 'a digit in the person''s name is refused');
select throws_ok($$ select public.lend_money(gen_random_uuid(), 'Rahul', 1000, public.t_acct('HDFC Bank'), public.t_today(), null, 'acct 1234') $$,
  '23514', null, 'a run of 4 digits in the note is refused');
select throws_ok($$ select public.lend_money(gen_random_uuid(), 'Rahul', 0, public.t_acct('HDFC Bank'), public.t_today()) $$,
  '23514', null, 'amount 0 is refused');
select throws_ok($$ select public.lend_money(gen_random_uuid(), 'Rahul', 1000, public.t_acct('HDFC Bank'), public.t_today() + 1) $$,
  'FC003', null, 'a future date is refused');
select throws_ok($$ select public.lend_money(gen_random_uuid(), 'Rahul', 1000, public.t_acct('HDFC Bank'), public.t_today(), public.t_today() - 1) $$,
  'FC051', null, 'a return date before the lending is refused');
select throws_ok($$ select public.lend_money(gen_random_uuid(), 'Rahul', 1000, public.t_acct('SBI'), public.t_today() - 10) $$,
  'FC039', null, 'a date before the account''s opening balance is refused');
select throws_ok($$ select public.lend_money(gen_random_uuid(), 'Rahul', 1000, public.t_lent_acct('a1000000-0000-4000-8000-000000000001'), public.t_today()) $$,
  'FC038', null, 'lending from a lent account is refused');
select throws_ok($$ select public.lend_money(gen_random_uuid(), 'Meena', 100000, public.t_acct('Cash in hand'), public.t_today()) $$,
  'FC035', null, 'lending more than the account holds asks first (shortfall)');
select lives_ok($$ select public.lend_money('a1000000-0000-4000-8000-000000000002', 'Meena', 100000, public.t_acct('Cash in hand'),
                                            public.t_today(), null, null, true) $$, '"Lend anyway" saves it');
select is(public.t_bal(public.t_acct('Cash in hand')), -95000::bigint, 'and Cash in hand goes below zero');

-- ------------------------------------------------------------ direct writes are refused
select throws_ok(
  $$ insert into public.transactions (type, amount_minor, currency, account_id, counter_account_id, occurred_on, idempotency_key)
     values ('transfer', 1000, 'INR', public.t_acct('HDFC Bank'), public.t_lent_acct('a1000000-0000-4000-8000-000000000001'), public.t_today(), gen_random_uuid()) $$,
  'FC068', null, 'a transfer into a lent account outside Money lent is refused');
select throws_ok(
  $$ insert into public.transactions (type, amount_minor, currency, account_id, category_id, occurred_on, idempotency_key)
     values ('expense', 1000, 'INR', public.t_lent_acct('a1000000-0000-4000-8000-000000000001'),
             (select id from public.categories where kind = 'expense' limit 1), public.t_today(), gen_random_uuid()) $$,
  'FC068', null, 'an expense on a lent account outside Money lent is refused');
select throws_ok(
  $$ update public.transactions set voided_at = now(), void_idempotency_key = gen_random_uuid()
     where id = (select lend_transaction_id from public.lendings where idempotency_key = 'a1000000-0000-4000-8000-000000000001') $$,
  'FC068', null, 'voiding the lending entry directly (Activity) is refused');
select throws_ok(
  $$ update public.accounts set name = 'Someone' where id = public.t_lent_acct('a1000000-0000-4000-8000-000000000001') $$,
  'FC068', null, 'renaming or archiving a lent account directly is refused');
select throws_ok(
  $$ insert into public.accounts (kind, name, currency, opening_balance_minor, opening_balance_date) values ('lent', 'X', 'INR', 0, public.t_today()) $$,
  'FC068', null, 'creating a lent account directly is refused');
select throws_ok(
  $$ update public.lendings set person = 'Someone' where idempotency_key = 'a1000000-0000-4000-8000-000000000001' $$,
  'FC068', null, 'changing a lending directly is refused');
select throws_ok(
  $$ select public.create_recurring_rule(gen_random_uuid(), 'transfer', 1000, 'monthly', public.t_today(), public.t_acct('HDFC Bank'),
                                         null, public.t_lent_acct('a1000000-0000-4000-8000-000000000001')) $$,
  'FC068', null, 'a recurring transfer into a lent account is refused');
select throws_ok(
  $$ select public.create_borrowing(gen_random_uuid(), 'Kiran', 1000, 'friends', null, null,
                                    public.t_lent_acct('a1000000-0000-4000-8000-000000000001'), public.t_today()) $$,
  'FC068', null, 'the borrowing functions (loan_write) cannot post into a lent account');

-- ------------------------------------------------------------ receive_lent_money
select lives_ok(
  $$ select public.receive_lent_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), 'b1000000-0000-4000-8000-000000000001',
                                      public.t_acct('SBI'), public.t_today() - 1, 200000) $$,
  'Rahul pays back ₹2,000 into SBI');
select is(public.t_bal(public.t_acct('SBI')), 200000::bigint, 'SBI rises by ₹2,000');
select is(public.t_earned(), 0::bigint, 'money back is not income');
select is(public.t_owed('a1000000-0000-4000-8000-000000000001'), 300000::bigint, '₹3,000 still owed');
select is(public.t_bal(public.t_lent_acct('a1000000-0000-4000-8000-000000000001')), 300000::bigint, 'the lent account agrees');
select is(
  (select (public.receive_lent_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), 'b1000000-0000-4000-8000-000000000001',
                                     public.t_acct('SBI'), public.t_today() - 1, 200000)).id),
  public.t_event('b1000000-0000-4000-8000-000000000001'), 'a retry returns the same receipt');
select throws_ok(
  $$ select public.receive_lent_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), 'b1000000-0000-4000-8000-000000000001',
                                      public.t_acct('SBI'), public.t_today() - 1, 100000) $$,
  'FC007', null, 'the same key for a different receipt is refused');
select throws_ok(
  $$ select public.receive_lent_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid(), public.t_acct('SBI'), public.t_today(), 300001) $$,
  'FC069', null, 'more than is still owed is refused');
select throws_ok(
  $$ select public.receive_lent_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid(), public.t_acct('SBI'), public.t_today() - 2, 100) $$,
  'FC074', null, 'a date before the money was lent is refused');
select throws_ok(
  $$ select public.receive_lent_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid(),
                                      public.t_lent_acct('a1000000-0000-4000-8000-000000000002'), public.t_today(), 100) $$,
  'FC038', null, 'receiving into a lent account is refused');

-- ------------------------------------------------------------ edit_lent_receipt
select lives_ok(
  $$ select public.edit_lent_receipt(public.t_event('b1000000-0000-4000-8000-000000000001'), 'b1000000-0000-4000-8000-0000000000e1',
                                     public.t_acct('SBI'), public.t_today() - 1, 250000) $$,
  'the receipt is corrected to ₹2,500');
select is(public.t_owed('a1000000-0000-4000-8000-000000000001'), 250000::bigint, '₹2,500 still owed');
select is(public.t_bal(public.t_acct('SBI')), 250000::bigint, 'SBI holds ₹2,500');
select ok(
  (select t.replaces_id is not null and exists (select 1 from public.transactions as o where o.id = t.replaces_id and o.voided_at is not null)
   from public.transactions as t join public.lending_events as e on e.transaction_id = t.id
   where e.idempotency_key = 'b1000000-0000-4000-8000-000000000001'),
  'the edit voids the old entry and the new one replaces it (history kept)');
select throws_ok(
  $$ select public.edit_lent_receipt(public.t_event('b1000000-0000-4000-8000-000000000001'), gen_random_uuid(),
                                     public.t_acct('SBI'), public.t_today() - 1, 500001) $$,
  'FC069', null, 'an edit may not receive more than was owed before it');
select throws_ok(
  $$ select public.edit_lent_receipt(public.t_event('b1000000-0000-4000-8000-000000000001'), gen_random_uuid(),
                                     public.t_acct('SBI'), public.t_today() - 1, 250000) $$,
  'FC017', null, 'an unchanged edit is refused');

-- ------------------------------------------------------------ edit_lending_money and update_lending
select throws_ok(
  $$ select public.edit_lending_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid(), 100000,
                                      public.t_acct('HDFC Bank'), public.t_today() - 1) $$,
  'FC070', null, 'the amount can''t go below what was received');
select throws_ok(
  $$ select public.edit_lending_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid(), 500000,
                                      public.t_acct('HDFC Bank'), public.t_today()) $$,
  'FC074', null, 'the date can''t move after money came back');
select throws_ok(
  $$ select public.edit_lending_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid(), 10000001,
                                      public.t_acct('HDFC Bank'), public.t_today() - 1) $$,
  'FC035', null, 'lending more on an edit asks first (the old amount counts as back in HDFC)');
select lives_ok(
  $$ select public.edit_lending_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), 'a1000000-0000-4000-8000-0000000000e1', 600000,
                                      public.t_acct('HDFC Bank'), public.t_today() - 20) $$,
  'the lending is corrected to ₹6,000, 20 days ago');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9400000::bigint, 'HDFC reflects ₹6,000 lent, once');
select is(public.t_owed('a1000000-0000-4000-8000-000000000001'), 350000::bigint, '₹3,500 still owed');
select is(public.t_bal(public.t_lent_acct('a1000000-0000-4000-8000-000000000001')), 350000::bigint, 'the lent account agrees after a date move');
select is(
  (select (public.edit_lending_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), 'a1000000-0000-4000-8000-0000000000e1', 600000,
                                     public.t_acct('HDFC Bank'), public.t_today() - 20)).lend_transaction_id),
  (select lend_transaction_id from public.lendings where idempotency_key = 'a1000000-0000-4000-8000-000000000001'),
  'a retry of the edit changes nothing');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9400000::bigint, 'HDFC unchanged by the retry');
select lives_ok(
  $$ select public.update_lending(public.t_lending('a1000000-0000-4000-8000-000000000001'), 'Rahul K', public.t_today() + 20, null) $$,
  'person and return date change');
select is((select name from public.accounts where id = public.t_lent_acct('a1000000-0000-4000-8000-000000000001')), 'Rahul K',
  'the lent account follows the name');
select throws_ok(
  $$ select public.update_lending(public.t_lending('a1000000-0000-4000-8000-000000000001'), 'Rahul K', public.t_today() - 1, null) $$,
  'FC041', null, 'a new return date can''t be in the past');

-- ------------------------------------------------------------ write_off_lending
select lives_ok(
  $$ select public.write_off_lending(public.t_lending('a1000000-0000-4000-8000-000000000001'), 'c1000000-0000-4000-8000-000000000001') $$,
  'A marks the rest "won''t get it back"');
select results_eq(
  $$ select t.type, t.amount_minor, c.name, c.system_key, t.account_id = public.t_lent_acct('a1000000-0000-4000-8000-000000000001')
     from public.lending_events as e join public.transactions as t on t.id = e.transaction_id join public.categories as c on c.id = t.category_id
     where e.idempotency_key = 'c1000000-0000-4000-8000-000000000001' $$,
  $$ values ('expense'::text, 350000::bigint, 'Money not returned'::text, 'money_not_returned'::text, true) $$,
  'the rest is an expense in "Money not returned" on the lent account');
select is(public.t_spent(), 350000::bigint, 'only the write-off counts as spending');
select is(public.t_status('a1000000-0000-4000-8000-000000000001'), 'written_off', 'status: written off');
select is(public.t_owed('a1000000-0000-4000-8000-000000000001'), 0::bigint, 'nothing owed');
select is(public.t_bal(public.t_lent_acct('a1000000-0000-4000-8000-000000000001')), 0::bigint, 'the lent account is at 0');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9400000::bigint, 'no money account moves');
select throws_ok($$ select public.write_off_lending(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid()) $$,
  'FC071', null, 'a second write-off is refused');
select throws_ok(
  $$ select public.receive_lent_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid(), public.t_acct('SBI'), public.t_today(), 100) $$,
  'FC073', null, 'money back after a write-off needs the undo first');
select throws_ok(
  $$ select public.void_lending_event(public.t_event('b1000000-0000-4000-8000-000000000001'), gen_random_uuid()) $$,
  'FC073', null, 'removing a receipt while written off is refused');
select throws_ok(
  $$ select public.edit_lending_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid(), 700000,
                                      public.t_acct('HDFC Bank'), public.t_today() - 20) $$,
  'FC073', null, 'changing the amount while written off is refused');
select throws_ok($$ select public.remove_lending(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid()) $$,
  'FC072', null, 'a lending with history can''t be removed');
select throws_ok(
  $$ update public.categories set archived_at = now() where system_key = 'money_not_returned' $$,
  'FC042', null, '"Money not returned" can''t be archived');

-- Undo "won't get it back"
select lives_ok(
  $$ select public.void_lending_event(public.t_event('c1000000-0000-4000-8000-000000000001'), 'c1000000-0000-4000-8000-0000000000a1') $$,
  'undo "won''t get it back"');
select is(public.t_owed('a1000000-0000-4000-8000-000000000001'), 350000::bigint, '₹3,500 owed again');
select is(public.t_status('a1000000-0000-4000-8000-000000000001'), 'open', 'status: open');
select is(public.t_spent(), 0::bigint, 'the expense is gone from spending');
select is(
  (select (public.void_lending_event(public.t_event('c1000000-0000-4000-8000-000000000001'), 'c1000000-0000-4000-8000-0000000000a1')).id),
  public.t_event('c1000000-0000-4000-8000-000000000001'), 'a retry of the undo returns it');
select throws_ok(
  $$ select public.void_lending_event(public.t_event('c1000000-0000-4000-8000-000000000001'), gen_random_uuid()) $$,
  'FC005', null, 'undoing twice with another key is refused');

-- "Mark settled" = the rest received into an account
select lives_ok(
  $$ select public.receive_lent_money(public.t_lending('a1000000-0000-4000-8000-000000000001'), 'b1000000-0000-4000-8000-000000000002',
                                      public.t_acct('HDFC Bank'), public.t_today(), 350000) $$,
  'the rest comes back into HDFC');
select is(public.t_status('a1000000-0000-4000-8000-000000000001'), 'settled', 'status: settled, automatically');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9750000::bigint, 'HDFC up by ₹3,500');
select throws_ok($$ select public.write_off_lending(public.t_lending('a1000000-0000-4000-8000-000000000001'), gen_random_uuid()) $$,
  'FC071', null, 'nothing left to write off');
select lives_ok(
  $$ select public.void_lending_event(public.t_event('b1000000-0000-4000-8000-000000000002'), gen_random_uuid(), 'Entered twice') $$,
  'a receipt is removed');
select is(public.t_status('a1000000-0000-4000-8000-000000000001'), 'open', 'open again');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9400000::bigint, 'HDFC back where it was');

-- The invariant, for every lending A has: still owed = the lent account's balance.
select ok(
  (select bool_and(p.owed_minor = public.t_bal(p.account_id)) from public.lending_progress as p),
  'owed_minor equals the lent account''s balance for every lending');

-- ------------------------------------------------------------ remove_lending
select lives_ok(
  $$ select public.lend_money('a1000000-0000-4000-8000-000000000003', 'Sita', 100000, public.t_acct('HDFC Bank'), public.t_today()) $$,
  'A lends Sita ₹1,000 by mistake');
select lives_ok(
  $$ select public.remove_lending(public.t_lending('a1000000-0000-4000-8000-000000000003'), 'a1000000-0000-4000-8000-0000000000d1') $$,
  'and removes it');
select is(public.t_bal(public.t_acct('HDFC Bank')), 9400000::bigint, 'the money is back in HDFC');
select ok(
  (select l.voided_at is not null and a.archived_at is not null and t.voided_at is not null
   from public.lendings as l join public.accounts as a on a.id = l.account_id join public.transactions as t on t.id = l.lend_transaction_id
   where l.idempotency_key = 'a1000000-0000-4000-8000-000000000003'),
  'removal voids the entry, marks the lending removed and archives its account (history kept)');
select is((select count(*)::int from public.lending_progress where person = 'Sita'), 0, 'a removed lending is not listed');
select is(
  (select (public.remove_lending(public.t_lending('a1000000-0000-4000-8000-000000000003'), 'a1000000-0000-4000-8000-0000000000d1')).id),
  public.t_lending('a1000000-0000-4000-8000-000000000003'), 'a retry of the removal returns it');
select throws_ok(
  $$ select public.receive_lent_money(public.t_lending('a1000000-0000-4000-8000-000000000003'), gen_random_uuid(), public.t_acct('HDFC Bank'), public.t_today(), 100) $$,
  'FC008', null, 'a removed lending takes nothing more');

-- ------------------------------------------------------------ B can't see or touch A's lendings
select set_config('test.a_lending', public.t_lending('a1000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.a_event', public.t_event('b1000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.a_hdfc', public.t_acct('HDFC Bank')::text, true);
select set_config('request.jwt.claims', '{"sub": "22222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
insert into public.accounts (kind, bank_type, name, currency, opening_balance_minor, opening_balance_date) values
  ('bank', 'savings', 'B Bank', 'INR', 1000000, public.t_today() - 30);

select is((select count(*)::int from public.lendings), 0, 'B sees none of A''s lendings');
select is((select count(*)::int from public.lending_events), 0, 'B sees none of A''s receipts');
select is((select count(*)::int from public.lending_progress), 0, 'B sees nothing in lending_progress');
select is((select count(*)::int from public.accounts where kind = 'lent'), 0, 'B sees none of A''s lent accounts');
select throws_ok(
  $$ select public.receive_lent_money(current_setting('test.a_lending')::uuid, gen_random_uuid(), public.t_acct('B Bank'), public.t_today(), 100) $$,
  'FC008', null, 'B can''t record money back on A''s lending');
select throws_ok(
  $$ select public.write_off_lending(current_setting('test.a_lending')::uuid, gen_random_uuid()) $$,
  'FC008', null, 'B can''t write off A''s lending');
select throws_ok(
  $$ select public.update_lending(current_setting('test.a_lending')::uuid, 'Mallory') $$,
  'FC008', null, 'B can''t change A''s lending');
select throws_ok(
  $$ select public.edit_lent_receipt(current_setting('test.a_event')::uuid, gen_random_uuid(), public.t_acct('B Bank'), public.t_today(), 100) $$,
  'FC008', null, 'B can''t edit A''s receipt');
select throws_ok(
  $$ select public.lend_money(gen_random_uuid(), 'Mallory', 100, current_setting('test.a_hdfc')::uuid, public.t_today()) $$,
  'FC010', null, 'B can''t lend from A''s account');

-- ------------------------------------------------------------ anon
reset role;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select throws_ok($$ select count(*) from public.lendings $$, '42501', null, 'anon can''t read lendings');
select throws_ok($$ select public.lend_money(gen_random_uuid(), 'X', 100, gen_random_uuid(), current_date) $$,
  '42501', null, 'anon can''t lend');

select * from finish();
rollback;
