-- pgTAP tests for the CSV-export and Apple-deletion rate limits (migration
-- 20261207120000_action_limits.sql). Run with `supabase test db` (CI). Everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

-- Users A and B (fictional).
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'asha@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'bala@example.test');

-- ------------------------------------------------------------ privileges (1-5)
select ok(not has_function_privilege('anon', 'public.take_action_slot(text)', 'EXECUTE'), 'anon cannot call it');
select ok(has_function_privilege('authenticated', 'public.take_action_slot(text)', 'EXECUTE'), 'signed-in users can call it');
select is((select prosecdef from pg_proc where oid = 'public.take_action_slot(text)'::regprocedure), true, 'runs as definer');
select ok(not has_table_privilege('authenticated', 'public.action_attempts', 'SELECT'), 'users cannot read the attempts');
select ok(not has_table_privilege('authenticated', 'public.action_attempts', 'INSERT'), 'users cannot write attempts directly');

-- ------------------------------------------------------------ CSV export: 10 an hour (6-7)
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;

select is((select count(*) from generate_series(1, 10) g where public.take_action_slot('csv_export')), 10::bigint, 'A gets 10 exports');
select is(public.take_action_slot('csv_export'), false, 'the 11th export in the hour is refused');

-- ------------------------------------------------------------ Apple deletion: 5 an hour, counted apart (8-10)
select is((select count(*) from generate_series(1, 5) g where public.take_action_slot('delete_apple')), 5::bigint, 'A gets 5 Apple deletion attempts, apart from exports');
select is(public.take_action_slot('delete_apple'), false, 'the 6th attempt in the hour is refused');

select throws_ok($$ select public.take_action_slot('anything') $$, '22023', null, 'unknown actions are refused');

-- ------------------------------------------------------------ per person (11)
select set_config('request.jwt.claims', '{"sub": "22222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is(public.take_action_slot('csv_export'), true, 'B is not limited by A');
reset role;

-- ------------------------------------------------------------ rolling hour, clean-up (12-13)
update public.action_attempts set created_at = now() - interval '61 minutes'
 where user_id = '11111111-1111-4111-8111-111111111111' and action = 'csv_export';
insert into public.action_attempts (user_id, action, created_at)
values ('11111111-1111-4111-8111-111111111111', 'csv_export', now() - interval '2 days');

select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;
select is(public.take_action_slot('csv_export'), true, 'an hour later A can export again');
reset role;
select is((select count(*) from public.action_attempts
            where user_id = '11111111-1111-4111-8111-111111111111' and created_at < now() - interval '1 day'), 0::bigint, 'rows older than a day are removed');

-- ------------------------------------------------------------ signed out (14)
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select is(public.take_action_slot('csv_export'), false, 'nobody signed in gets no slot');

select * from finish();
rollback;
