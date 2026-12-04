-- pgTAP tests for usage and failure signals (migration 20261204180000_app_signals.sql).
-- Run with `supabase test db` (CI). Everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'asha@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'bala@example.test');

-- ------------------------------------------------------------ structure and privileges
select ok((select relrowsecurity from pg_class where oid = 'public.app_activity'::regclass), 'RLS is on for app_activity');
select ok((select relrowsecurity from pg_class where oid = 'public.client_errors'::regclass), 'RLS is on for client_errors');
select ok(not has_table_privilege('authenticated', 'public.app_activity', 'SELECT')
          and not has_table_privilege('authenticated', 'public.app_activity', 'INSERT')
          and not has_table_privilege('authenticated', 'public.app_activity', 'UPDATE')
          and not has_table_privilege('authenticated', 'public.app_activity', 'DELETE'), 'users have no table access to app_activity');
select ok(not has_table_privilege('authenticated', 'public.client_errors', 'SELECT')
          and not has_table_privilege('anon', 'public.client_errors', 'SELECT')
          and not has_table_privilege('authenticated', 'public.client_errors', 'DELETE'), 'nobody can read client_errors');
select ok(not has_function_privilege('anon', 'public.note_app_open(text, text)', 'EXECUTE'), 'anon cannot note an app open');
select ok(has_function_privilege('anon', 'public.log_client_error(text, text, text, text)', 'EXECUTE'), 'a failed sign-in can be logged signed out');
select ok(not has_function_privilege('authenticated', 'public.prune_app_signals()', 'EXECUTE'), 'users cannot prune');

-- ------------------------------------------------------------ A opens the app
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok($$ select public.note_app_open('android', '1.0.0') $$, 'A opens the phone app');
select lives_ok($$ select public.note_app_open('android', '1.0.1') $$, 'and again the same day');
select lives_ok($$ select public.note_app_open('web', 'a1b2c3d4e5f6') $$, 'and the web');
select throws_ok($$ select count(*) from public.app_activity $$, '42501', null, 'A cannot read app_activity');
select throws_ok($$ select public.note_app_open('desktop', '1.0.0') $$, '23514', null, 'an unknown platform is refused');

select lives_ok($$ select public.log_client_error('android', '1.0.0', 'record_transaction', 'FC035') $$, 'A logs a failed save');
select throws_ok($$ select count(*) from public.client_errors $$, '42501', null, 'A cannot read client_errors');
select throws_ok($$ select public.log_client_error('android', '1.0.0', 'Note: rent ₹25,000', 'FC035') $$, '23514', null, 'free text as the screen is refused');
select throws_ok($$ select public.log_client_error('android', '1.0.0', 'record_transaction', 'amount 25000 to HDFC') $$, '23514', null, 'free text as the code is refused');

reset role;
select results_eq($$ select platform, app_version from public.app_activity order by platform $$,
  $$ values ('android'::text, '1.0.0'::text), ('web'::text, 'a1b2c3d4e5f6'::text) $$, 'one row per platform; the second open that day changed nothing');
select results_eq($$ select user_id, platform, screen, error_code from public.client_errors $$,
  $$ values ('11111111-1111-4111-8111-111111111111'::uuid, 'android'::text, 'record_transaction'::text, 'FC035'::text) $$, 'exactly one error row, with the caller''s id');

-- A new day updates the row.
update public.app_activity set last_seen_date = last_seen_date - 1 where platform = 'android';
set local role authenticated;
select lives_ok($$ select public.note_app_open('android', '1.0.1') $$, 'A opens the app the next day');
reset role;
select is((select app_version from public.app_activity where platform = 'android'), '1.0.1', 'the next day records the new version');

-- ------------------------------------------------------------ signed out
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select lives_ok($$ select public.log_client_error('web', 'a1b2c3d4e5f6', 'sign_in', 'invalid_credentials') $$, 'a failed sign-in is logged signed out');
reset role;
select is((select count(*) from public.client_errors where user_id is null and screen = 'sign_in'), 1::bigint, 'with no user id');

-- ------------------------------------------------------------ caps and retention
insert into public.client_errors (user_id, platform, app_version, screen, error_code)
  select '22222222-2222-4222-8222-222222222222', 'ios', '1.0.0', 'record_transaction', 'FC035' from generate_series(1, 200);
select set_config('request.jwt.claims', '{"sub": "22222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
set local role authenticated;
select is((select public.log_client_error('ios', '1.0.0', 'record_transaction', 'FC035')), false, 'over 200 a day are dropped quietly');
reset role;

update public.client_errors set created_at = now() - interval '91 days' where user_id = '22222222-2222-4222-8222-222222222222';
select is((select public.prune_app_signals()), 200, 'rows older than 90 days are pruned');

select * from finish();
rollback;
