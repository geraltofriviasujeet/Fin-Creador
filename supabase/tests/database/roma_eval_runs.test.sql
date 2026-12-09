-- pgTAP tests for Roma eval runs (migration 20261212130000_roma_eval_runs.sql): the narrow,
-- secret-gated write path and the admin reader. Run with `supabase test db` (CI). Rolled back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

insert into auth.users (id, email, created_at) values
  ('e0000000-0000-4000-8000-000000000000', 'evals-admin@example.test', now()),
  ('e0000000-0000-4000-8000-000000000001', 'evals-person@example.test', now());
insert into public.admins (user_id) values ('e0000000-0000-4000-8000-000000000000');
insert into public.roma_eval_writers (secret_sha256)
values (encode(sha256(convert_to('test-eval-secret-0123456789abcdef0123456789', 'UTF8')), 'hex'));

create function pg_temp.run(p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object(
    'ran_at', now(), 'git_sha', 'abc1234', 'model', 'claude-haiku-5-5', 'trigger', 'schedule',
    'cases', 40, 'passed', 36, 'overall_score', 90.0,
    'categories', '{"calculations": {"cases": 7, "passed": 6}}'::jsonb,
    'p50_ms', 4200, 'p90_ms', 9100, 'cost_usd', 0.061234,
    'failures', '[{"id": "calc-rent-year", "category": "calculations", "reason": "missing ₹3,00,000"}]'::jsonb
  ) || p_extra;
$$;
-- Kept in a setting: the anon role below reads it without touching this session's temp schema.
select set_config('test.run', pg_temp.run()::text, true);

-- ------------------------------------------------------------ privileges
select ok((select relrowsecurity from pg_class where oid = 'public.roma_eval_runs'::regclass)
          and (select relrowsecurity from pg_class where oid = 'public.roma_eval_writers'::regclass), 'RLS is on for both tables');
select ok(not has_table_privilege('anon', 'public.roma_eval_runs', 'INSERT')
          and not has_table_privilege('anon', 'public.roma_eval_runs', 'SELECT')
          and not has_table_privilege('authenticated', 'public.roma_eval_runs', 'SELECT')
          and not has_table_privilege('anon', 'public.roma_eval_writers', 'SELECT')
          and not has_table_privilege('authenticated', 'public.roma_eval_writers', 'INSERT'), 'no client can read or write either table');
select ok(has_function_privilege('anon', 'public.roma_eval_record(text, jsonb)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.roma_eval_record(text, jsonb)', 'EXECUTE'), 'only the public key calls the write path');
select ok(not has_function_privilege('anon', 'public.admin_roma_evals(integer)', 'EXECUTE'), 'signed out: no reader');

-- ------------------------------------------------------------ the write path, as CI calls it (anon)
set local role anon;
select throws_ok($$ select public.roma_eval_record(null, current_setting('test.run')::jsonb) $$, 'FC091', null, 'no secret: not allowed');
select throws_ok($$ select public.roma_eval_record('wrong-secret-0123456789abcdef0123456789', current_setting('test.run')::jsonb) $$, 'FC091', null, 'wrong secret: not allowed');
select lives_ok($$ select public.roma_eval_record('test-eval-secret-0123456789abcdef0123456789', current_setting('test.run')::jsonb) $$, 'the eval secret stores a run');
select throws_ok($$ select public.roma_eval_record('test-eval-secret-0123456789abcdef0123456789', (current_setting('test.run')::jsonb || '{"answer": "text"}'::jsonb)) $$, 'FC092', null, 'an unknown key is refused (no answer text)');
select throws_ok($$ select public.roma_eval_record('test-eval-secret-0123456789abcdef0123456789', (current_setting('test.run')::jsonb || '{"passed": 41}'::jsonb)) $$, 'FC092', null, 'more passed than cases is refused');
select throws_ok($$ select public.roma_eval_record('test-eval-secret-0123456789abcdef0123456789', (current_setting('test.run')::jsonb || '{"git_sha": "main; drop"}'::jsonb)) $$, 'FC092', null, 'a bad git sha is refused');
select throws_ok($$ select public.roma_eval_record('test-eval-secret-0123456789abcdef0123456789', (current_setting('test.run')::jsonb || '{"cost_usd": 9}'::jsonb)) $$, 'FC092', null, 'an impossible cost is refused');
select throws_ok($$ select public.roma_eval_record('test-eval-secret-0123456789abcdef0123456789', '[]'::jsonb) $$, 'FC092', null, 'not an object');
select throws_ok($$ select * from public.roma_eval_runs $$, '42501', null, 'the caller still cannot read runs');
reset role;

select is((select count(*) from public.roma_eval_runs), 1::bigint, 'one run stored');

-- 30 a day
insert into public.roma_eval_runs (ran_at, git_sha, model, trigger, cases, passed, overall_score, categories, p50_ms, p90_ms, cost_usd)
select now(), 'abc1234', 'claude-haiku-5-5', 'push', 40, 40, 100, '{}', 1, 2, 0 from generate_series(1, 29);
set local role anon;
select throws_ok($$ select public.roma_eval_record('test-eval-secret-0123456789abcdef0123456789', current_setting('test.run')::jsonb) $$, 'FC092', null, 'the 31st run in a day is refused');
reset role;
delete from public.roma_eval_runs where trigger = 'push';

-- ------------------------------------------------------------ the reader
select set_config('request.jwt.claims', jsonb_build_object('sub', 'e0000000-0000-4000-8000-000000000001', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text, true);
set local role authenticated;
select throws_ok($$ select public.admin_roma_evals(30) $$, 'FC087', null, 'non-admin: not found');
reset role;

select set_config('request.jwt.claims', jsonb_build_object('sub', 'e0000000-0000-4000-8000-000000000000', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text, true);
set local role authenticated;
select is(jsonb_array_length(public.admin_roma_evals(30) -> 'runs'), 1, 'the run in the trend');
select is((public.admin_roma_evals(30) -> 'latest' ->> 'overall_score')::numeric, 90.0, 'the latest run''s score');
select is(public.admin_roma_evals(30) -> 'latest' -> 'failures' -> 0 ->> 'id', 'calc-rent-year', 'and which case failed');
select throws_ok($$ select public.admin_roma_evals(3) $$, 'FC090', null, 'only 7, 30 or 90 days');
reset role;

select * from finish();
rollback;
