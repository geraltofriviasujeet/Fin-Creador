-- pgTAP tests for home_summary (migration 20261211120000_home_summary.sql). Run with
-- `supabase test db` (CI). Everything is rolled back. Fictional people and amounts only.
-- Parity: each array equals what the old table-by-table read returned (same columns, filters
-- and order), on empty data and with an open loan, an archived (closed) loan, a card with no
-- statements or dues, a borrowing, a statutory due and money lent. The figures built from these
-- rows are compared with the old read in packages/api/src/loans/summary.test.ts.
begin;
create extension if not exists pgtap with schema extensions;

select plan(36);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'asha@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'bala@example.test');

-- Helpers (SECURITY INVOKER: RLS applies to whoever calls them).
create function public.t_today() returns date language sql stable set search_path = ''
  as $$ select public.user_local_today((select auth.uid())) $$;
create function public.t_month_start() returns date language sql stable set search_path = ''
  as $$ select pg_catalog.make_date(extract(year from public.t_today())::integer, extract(month from public.t_today())::integer, 1) $$;
create function public.t_acct(p_name text) returns uuid language sql stable set search_path = ''
  as $$ select a.id from public.accounts as a where a.name = p_name and a.kind in ('bank', 'cash', 'other') $$;
create function public.t_loan(p_key uuid) returns uuid language sql stable set search_path = ''
  as $$ select l.id from public.loans as l where l.idempotency_key = p_key $$;
create function public.t_card(p_key uuid) returns uuid language sql stable set search_path = ''
  as $$ select c.id from public.credit_cards as c where c.idempotency_key = p_key $$;
-- One array of home_summary as a set of ids, in its order.
create function public.t_ids(p_key text) returns text[] language sql stable set search_path = ''
  as $$ select coalesce(array_agg(e.value->>'id' order by e.ordinality), '{}')
        from jsonb_array_elements(public.home_summary()->p_key) with ordinality as e $$;
create function public.t_loan_create(p_key uuid, p_lender text) returns public.loans language sql set search_path = ''
  as $$ select * from public.create_loan(p_key, 'home', p_lender, 2000000, 1000000, 1200, 'floating', 24,
        'ongoing', 500000, 12, public.t_month_start(), 44424, 44424) $$;
grant execute on function public.t_today(), public.t_month_start(), public.t_acct(text), public.t_loan(uuid), public.t_card(uuid),
  public.t_ids(text), public.t_loan_create(uuid, text) to authenticated;

-- ------------------------------------------------------------ structure and privileges
select has_function('public', 'home_summary', array[]::text[], 'home_summary() exists');
select ok((select not p.prosecdef and p.provolatile = 's' from pg_proc as p where p.oid = 'public.home_summary()'::regprocedure),
  'home_summary runs with the caller''s rights (RLS applies) and is read only (stable)');
select ok(has_function_privilege('authenticated', 'public.home_summary()', 'EXECUTE'), 'authenticated can call it');
select ok(not has_function_privilege('anon', 'public.home_summary()', 'EXECUTE'), 'anon cannot call it');

-- ------------------------------------------------------------ as A: nothing yet
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;

insert into public.accounts (kind, bank_type, name, currency, opening_balance_minor, opening_balance_date) values
  ('bank', 'savings', 'HDFC Bank', 'INR', 10000000, public.t_today() - 30),
  ('bank', 'savings', 'SBI', 'INR', 0, public.t_today() - 5);

select is(public.home_summary()->>'today', public.t_today()::text, 'today is the profile-time-zone date');
select is(public.home_summary()->>'currency', 'INR', 'currency is the profile currency');
select ok((select bool_and(jsonb_typeof(public.home_summary()->k) = 'array' and jsonb_array_length(public.home_summary()->k) = 0)
           from unnest(array['loans', 'loan_due_items', 'due_payments', 'cards', 'card_statements', 'short_term_dues', 'card_bill_progress',
                             'borrowings', 'liability_payments', 'liability_payment_accounts', 'due_payment_items', 'borrowing_due_progress',
                             'borrowing_receipts', 'card_accounts_with_entries', 'statutory_dues', 'statutory_items', 'statutory_payments',
                             'lending_progress', 'lending_events', 'lending_transactions']) as k),
  'no loans, cards, borrowings, dues or lending: every one of those arrays is empty (never null)');
select is(public.t_ids('accounts'), (select array_agg(a.id::text order by a.created_at, a.id) from public.accounts as a),
  'accounts: every account, oldest first');

-- ------------------------------------------------------------ as A: some of everything
select lives_ok($$ select public.t_loan_create('1a000000-0000-4000-8000-000000000001', 'HDFC Bank') $$, 'A adds an open loan');
select lives_ok($$ select public.t_loan_create('1a000000-0000-4000-8000-000000000002', 'SBI') $$, 'A adds a second loan');
select lives_ok($$ select public.set_loan_archived(public.t_loan('1a000000-0000-4000-8000-000000000002'), true) $$, '... and closes (archives) it');
select lives_ok($$ select public.create_card('c1000000-0000-4000-8000-000000000001', 'HDFC Bank', 10000000, 20, 8, 0, 'Travel') $$,
  'A adds a card with no statements or dues');
select lives_ok(
  $$ select public.create_borrowing('b1000000-0000-4000-8000-000000000001', 'Ravi', 2000000, 'friends', p_received_account_id => public.t_acct('HDFC Bank'),
       p_received_on => public.t_today() - 5, p_return_on => public.t_today() + 30, p_return_plan => 'once', p_pay_from_account_id => public.t_acct('HDFC Bank')) $$,
  'A borrows from Ravi into HDFC');
select lives_ok(
  $$ select public.create_statutory_due('e1000000-0000-4000-8000-000000000001', 'income_tax', 5000000, public.t_today() + 10,
       'Advance tax', p_pay_from_account_id => public.t_acct('SBI')) $$,
  'A adds a statutory due paid from SBI');
select lives_ok(
  $$ select public.lend_money('a1000000-0000-4000-8000-000000000001', 'Rahul', 500000, public.t_acct('HDFC Bank'),
       public.t_today() - 1, public.t_today() + 16, 'Trip') $$,
  'A lends Rahul money from HDFC');
select lives_ok(
  $$ select public.receive_lent_money((select l.id from public.lendings as l where l.idempotency_key = 'a1000000-0000-4000-8000-000000000001'),
       'b2000000-0000-4000-8000-000000000001', public.t_acct('SBI'), public.t_today() - 1, 200000) $$,
  'Rahul pays some back into SBI');

-- Parity with the old reads: same rows, same order.
select is(public.t_ids('loans'), (select array_agg(l.id::text order by l.created_at, l.id) from public.loans as l),
  'loans: both, the closed one included, oldest first');
select is(jsonb_array_length(public.home_summary()->'loans'), 2, '... two loans');
select is(public.t_ids('loan_due_items'),
  (select array_agg(d.id::text order by d.due_date, d.id) from public.due_items as d where d.loan_id is not null),
  'loan_due_items: every loan due item (all pages), by due date');
select ok(jsonb_array_length(public.home_summary()->'loan_due_items') > 0, '... and there are some');
select is(public.t_ids('due_payments'), (select coalesce(array_agg(p.id::text order by p.id), '{}') from public.due_payments as p where p.voided_at is null),
  'due_payments: the live ones');
select is(public.t_ids('accounts'), (select array_agg(a.id::text order by a.created_at, a.id) from public.accounts as a),
  'accounts: every account (loan, card, borrowing and lent accounts and archived ones too)');
select is(
  (select (e->>'opening_balance_minor')::bigint + (e->>'inflow_minor')::bigint - (e->>'outflow_minor')::bigint
   from jsonb_array_elements(public.home_summary()->'accounts') as e where e->>'id' = public.t_acct('HDFC Bank')::text),
  (select a.opening_balance_minor + b.inflow_minor - b.outflow_minor from public.accounts as a
   join public.account_balances as b on b.account_id = a.id where a.id = public.t_acct('HDFC Bank')),
  'a balance worked out from the summary equals account_balances');
select is(public.t_ids('cards'), (select array_agg(c.id::text) from public.credit_cards as c), 'cards: the one card');
select is(jsonb_array_length(public.home_summary()->'card_statements'), 0, 'a card with no statements: none');
select is(jsonb_array_length(public.home_summary()->'card_accounts_with_entries'), 0, '... and no entries');
select is(public.t_ids('short_term_dues'),
  (select coalesce(array_agg(d.id::text order by d.id), '{}') from public.due_items as d where d.kind in ('card_bill', 'borrowing_due')),
  'short_term_dues: card bills and borrowing dues, by id (the card has none)');
select is(public.t_ids('borrowings'), (select array_agg(b.id::text) from public.borrowings as b), 'borrowings: the one borrowing');
select is((select e->>'counter_account_id' from jsonb_array_elements(public.home_summary()->'borrowing_receipts') as e),
  public.t_acct('HDFC Bank')::text, 'borrowing_receipts: the receipt went into HDFC');
select is(public.t_ids('statutory_dues'), (select array_agg(s.id::text) from public.statutory_dues as s), 'statutory_dues: the one due');
select is(public.t_ids('statutory_items'),
  (select coalesce(array_agg(d.id::text order by d.id), '{}') from public.due_items as d where d.kind = 'statutory_due'), 'statutory_items: its due items');
select is(jsonb_array_length(public.home_summary()->'lending_progress'), 1, 'lending_progress: the one lending');
select is((select (e->>'owed_minor')::bigint from jsonb_array_elements(public.home_summary()->'lending_progress') as e),
  (select g.owed_minor from public.lending_progress as g), '... with the view''s figures as they are');
select is(public.t_ids('lending_transactions'),
  (select array_agg(t.id::text order by t.id) from public.transactions as t
   where t.id in (select e.transaction_id from public.lending_events as e where e.voided_at is null)),
  'lending_transactions: the entries of the live lending events');

-- ------------------------------------------------------------ as B: none of A's rows
select set_config('request.jwt.claims', '{"sub": "22222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);

select ok((select bool_and(jsonb_array_length(public.home_summary()->k) = 0)
           from unnest(array['loans', 'loan_due_items', 'due_payments', 'cards', 'short_term_dues', 'borrowings',
                             'borrowing_receipts', 'statutory_dues', 'statutory_items', 'lending_progress', 'lending_events',
                             'lending_transactions']) as k),
  'B sees none of A''s loans, cards, borrowings, dues or lending');

-- ------------------------------------------------------------ anon
reset role;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select throws_ok($$ select public.home_summary() $$, '42501', null, 'anon is refused');

select * from finish();
rollback;
