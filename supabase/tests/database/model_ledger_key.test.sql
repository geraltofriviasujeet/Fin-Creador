-- pgTAP tests for server-only ledger writes (migration 20261212150000_model_ledger_key.sql): a
-- signed-in person can't open, settle or release Roma, UPI-categorising or web-lookup spend
-- themselves; the web server's key can, and the caps still count. Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

insert into public.model_ledger_keys (secret_sha256)
values (encode(sha256(convert_to('test-ledger-key-0123456789abcdef0123456789', 'UTF8')), 'hex'));

insert into auth.users (id, email) values ('d1000000-0000-4000-8000-00000000000a', 'ledger-a@example.test');
update public.profiles set roma_enabled = true where id = 'd1000000-0000-4000-8000-00000000000a';
update public.roma_settings set monthly_budget_usd = 5, user_monthly_budget_usd = 1, user_daily_requests = 50, reserve_usd = 0.01, enabled = true;
insert into public.roma_usage (id, user_id, provider, model, status, reserved_usd) values
  ('d2000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-00000000000a', 'anthropic', 'claude-haiku-5-5', 'reserved', 0.01);
insert into public.import_category_usage (id, user_id, provider, model, status, reserved_usd) values
  ('d3000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-00000000000a', 'anthropic', 'claude-haiku-5-5', 'reserved', 0.01);

-- ------------------------------------------------------------ privileges
select ok((select relrowsecurity from pg_class where oid = 'public.model_ledger_keys'::regclass)
          and not has_table_privilege('authenticated', 'public.model_ledger_keys', 'SELECT')
          and not has_table_privilege('anon', 'public.model_ledger_keys', 'SELECT'), 'nobody reads the key hashes');
select ok(not has_function_privilege('authenticated', 'public.server_key_assert(text)', 'EXECUTE'), 'the key check itself is not callable');
select ok(not has_function_privilege('authenticated', 'public.roma_begin_request(text, text)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.roma_settle_request(uuid, integer, integer, numeric, text)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.roma_release_request(uuid)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.import_categories_begin(text, text)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.import_categories_settle(uuid, integer, integer, numeric)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.import_categories_release(uuid)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.roma_search_begin(uuid, text, boolean)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.roma_search_settle(uuid, integer)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.roma_search_release(uuid)', 'EXECUTE'), 'no ledger function is callable by a signed-in person');

-- ------------------------------------------------------------ the person, directly
select set_config('request.jwt.claims', '{"sub": "d1000000-0000-4000-8000-00000000000a", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.roma_settle_request('d2000000-0000-4000-8000-000000000001', 1, 1, 0, 'answered') $$, '42501', null,
  'settling their own question (cost, tokens, outcome) is refused');
select throws_ok($$ select public.roma_release_request('d2000000-0000-4000-8000-000000000001') $$, '42501', null, 'releasing it is refused');
select throws_ok($$ select * from public.roma_begin_request('anthropic', 'claude-haiku-5-5') $$, '42501', null, 'opening a reservation is refused');
select throws_ok($$ select public.import_categories_settle('d3000000-0000-4000-8000-000000000001', 1, 1, 0) $$, '42501', null, 'the import ledger too');
select throws_ok($$ select public.roma_search_settle('d2000000-0000-4000-8000-000000000001', 0) $$, '42501', null, 'and web lookups');
select throws_ok($$ select public.server_roma_settle_request(null, 'd2000000-0000-4000-8000-000000000001', 1, 1, 0, 'answered') $$, 'FC093', null,
  'the server twin without the key is refused');
select throws_ok($$ select public.server_roma_settle_request('a-guess-at-the-key-0123456789abcdef01234', 'd2000000-0000-4000-8000-000000000001', 1, 1, 0, 'answered') $$, 'FC093', null,
  'and with a wrong key');

-- ------------------------------------------------------------ the server's key (same person's token)
select is(public.server_roma_settle_request('test-ledger-key-0123456789abcdef0123456789', 'd2000000-0000-4000-8000-000000000001', 3000, 400, 0.002, 'answered'), true,
  'the server settles the question');
select is(public.server_import_categories_settle('test-ledger-key-0123456789abcdef0123456789', 'd3000000-0000-4000-8000-000000000001', 100, 50, 0.001), true,
  'and an import');
select is((select b.outcome from public.server_roma_begin_request('test-ledger-key-0123456789abcdef0123456789', 'anthropic', 'claude-haiku-5-5') as b), 'ok',
  'and opens a new reservation under the same rules');
reset role;

select is((select status || '/' || cost_usd::text || '/' || outcome from public.roma_usage where id = 'd2000000-0000-4000-8000-000000000001'),
  'settled/0.002000/answered', 'cost and outcome stored as the server sent them');
-- Caps count both ledgers: 0.002 settled + 0.001 import + the new 0.01 reservation.
select is(public.model_spend_since(date_trunc('month', now() at time zone 'UTC') at time zone 'UTC', 'd1000000-0000-4000-8000-00000000000a'), 0.013::numeric,
  'the monthly cap counts the server''s writes as before');

select * from finish();
rollback;
