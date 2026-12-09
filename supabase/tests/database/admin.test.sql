-- pgTAP tests for the admin Command Centre (migration 20261210120000_admin.sql).
-- Run with `supabase test db` (CI). Everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(53);

-- A: admin. B: a person, not an admin. C: admin whose web session is old. Every account's
-- last_sign_in_at is fresh (as after a sign-in on another device): only the session's own
-- sign-in time (the JWT's amr) counts.
insert into auth.users (id, email, last_sign_in_at, created_at) values
  ('11111111-1111-4111-8111-111111111111', 'asha@example.test', now(), now()),
  ('22222222-2222-4222-8222-222222222222', 'bala@example.test', now(), now()),
  ('33333333-3333-4333-8333-333333333333', 'chen@example.test', now(), now());

-- JWT claims for a session of p_user that signed in p_ago ago (null: no amr in the token).
create function pg_temp.session(p_user uuid, p_ago interval) returns text language sql as $$
  select (jsonb_build_object('sub', p_user, 'role', 'authenticated')
         || case when p_ago is null then '{}'::jsonb
                 else jsonb_build_object('amr', jsonb_build_array(
                        jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now() - p_ago)::bigint))) end)::text;
$$;
insert into public.admins (user_id) values
  ('11111111-1111-4111-8111-111111111111'),
  ('33333333-3333-4333-8333-333333333333');

-- Signals, feedback and Roma rows, written as the owner.
insert into public.app_activity_days (user_id, platform, day, app_version) values
  ('11111111-1111-4111-8111-111111111111', 'web', public.user_local_today('11111111-1111-4111-8111-111111111111'), 'abc123'),
  ('22222222-2222-4222-8222-222222222222', 'android', public.user_local_today('11111111-1111-4111-8111-111111111111'), '1.0.0'),
  ('22222222-2222-4222-8222-222222222222', 'ios', public.user_local_today('11111111-1111-4111-8111-111111111111') - 3, '1.0.0'),
  ('22222222-2222-4222-8222-222222222222', 'android', public.user_local_today('11111111-1111-4111-8111-111111111111') - 40, '0.9.0');
insert into public.client_errors (user_id, platform, app_version, screen, error_code, created_at) values
  ('22222222-2222-4222-8222-222222222222', 'android', '1.0.0', 'record_transaction', 'FC035', now()),
  ('22222222-2222-4222-8222-222222222222', 'android', '1.0.0', 'record_transaction', 'FC035', now() - interval '10 days'),
  (null, 'web', 'abc123', 'sign_in', 'invalid_credentials', now()),
  ('22222222-2222-4222-8222-222222222222', 'ios', '1.0.0', 'roma', 'timeout', now() - interval '60 days');
insert into public.feedback (user_id, platform, app_version, kind, rating, message) values
  ('22222222-2222-4222-8222-222222222222', 'android', '1.0.0', 'bug', 2, 'The add button is hard to reach');

-- roma_feedback rows without real conversations: the trigger (which copies the person's own turn)
-- is off for this setup only.
alter table public.roma_feedback disable trigger roma_feedback_validate;
insert into public.roma_feedback (user_id, rating, reason, shared, shared_snapshot) values
  ('22222222-2222-4222-8222-222222222222', 'up', null, false, null),
  ('22222222-2222-4222-8222-222222222222', 'down', 'wrong_numbers', true, '{"question": "Q1 shared", "answer": "A1 shared"}'),
  ('11111111-1111-4111-8111-111111111111', 'down', 'too_long', false, null);
alter table public.roma_feedback enable trigger roma_feedback_validate;
insert into public.roma_usage (user_id, provider, model, status, reserved_usd, input_tokens, output_tokens, cost_usd, ended_at) values
  ('22222222-2222-4222-8222-222222222222', 'test', 'test-model', 'settled', 0.01, 100, 50, 0.002, now()),
  ('22222222-2222-4222-8222-222222222222', 'test', 'test-model', 'released', 0.01, null, null, null, now());

-- ------------------------------------------------------------ structure and privileges
select ok((select relrowsecurity from pg_class where oid = 'public.admins'::regclass), 'RLS is on for admins');
select ok(not has_table_privilege('authenticated', 'public.admins', 'SELECT')
          and not has_table_privilege('authenticated', 'public.admins', 'INSERT')
          and not has_table_privilege('anon', 'public.admins', 'SELECT'), 'nobody can read or add admins');
select ok(not has_function_privilege('authenticated', 'public.admin_assert()', 'EXECUTE'), 'the check itself is not callable');
select ok(not has_function_privilege('anon', 'public.admin_gate()', 'EXECUTE')
          and not has_function_privilege('anon', 'public.admin_overview(integer)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.admin_feedback_list(integer, text, text, timestamptz, integer)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.admin_set_feedback_status(uuid, text)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.admin_roma_quality(integer)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.admin_roma_shared(integer)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.admin_errors(integer)', 'EXECUTE'), 'signed-out callers can call no admin function');
select is((select count(*) from cron.job where jobname = 'app-signals-retention' and command like '%prune_app_signals()%'), 1::bigint,
  'the 90-day cleanup is scheduled daily');
select is((select schedule from cron.job where jobname = 'app-signals-retention'), '45 20 * * *', 'at 20:45 UTC (02:15 IST)');

-- ------------------------------------------------------------ B is not an admin: FC087 everywhere
select set_config('request.jwt.claims', pg_temp.session('22222222-2222-4222-8222-222222222222', interval '1 minute'), true);
set local role authenticated;

select throws_ok($$ select public.admin_gate() $$, 'FC087', null, 'non-admin: gate is not found');
select throws_ok($$ select public.admin_overview(30) $$, 'FC087', null, 'non-admin: overview is not found');
select throws_ok($$ select * from public.admin_feedback_list(30) $$, 'FC087', null, 'non-admin: feedback inbox is not found');
select throws_ok($$ select public.admin_set_feedback_status((select id from public.feedback limit 1), 'done') $$, 'FC087', null, 'non-admin: cannot mark feedback');
select throws_ok($$ select public.admin_roma_quality(30) $$, 'FC087', null, 'non-admin: Roma quality is not found');
select throws_ok($$ select * from public.admin_roma_shared() $$, 'FC087', null, 'non-admin: shared answers are not found');
select throws_ok($$ select public.admin_errors(30) $$, 'FC087', null, 'non-admin: errors are not found');
select throws_ok($$ select * from public.admins $$, '42501', null, 'non-admin cannot read admins');
select throws_ok($$ insert into public.admins (user_id) values ('22222222-2222-4222-8222-222222222222') $$, '42501', null, 'non-admin cannot make themselves an admin');
select throws_ok($$ update public.feedback set status = 'done' $$, '42501', null, 'a person cannot change feedback status directly');

reset role;
select is((select status from public.feedback), 'new', 'feedback is still new');

-- No session at all (role authenticated without a user): also not found.
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.admin_overview(30) $$, 'FC087', null, 'no user: not found');
reset role;

-- ------------------------------------------------------------ C: an old session (61 minutes)
-- C signed in on another device just now (last_sign_in_at is fresh); this session is old.
select set_config('request.jwt.claims', pg_temp.session('33333333-3333-4333-8333-333333333333', interval '61 minutes'), true);
set local role authenticated;

select is(public.admin_gate(), 'reauth', 'old session, fresh sign-in on another device: still asked to sign in again');
select throws_ok($$ select public.admin_overview(30) $$, 'FC088', null, 'old sign-in: overview asks to sign in again');
select throws_ok($$ select * from public.admin_feedback_list(30) $$, 'FC088', null, 'old sign-in: inbox asks to sign in again');
select throws_ok($$ select public.admin_set_feedback_status((select null::uuid), 'done') $$, 'FC088', null, 'old sign-in: cannot mark feedback');
select throws_ok($$ select public.admin_errors(30) $$, 'FC088', null, 'old sign-in: errors ask to sign in again');
reset role;

-- A token without amr is refused.
select set_config('request.jwt.claims', pg_temp.session('33333333-3333-4333-8333-333333333333', null), true);
set local role authenticated;
select is(public.admin_gate(), 'reauth', 'no sign-in time in the token: sign in again');
reset role;

-- Several methods: the latest counts.
select set_config('request.jwt.claims', jsonb_build_object('sub', '33333333-3333-4333-8333-333333333333', 'role', 'authenticated', 'amr', jsonb_build_array(
  jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now() - interval '3 hours')::bigint),
  jsonb_build_object('method', 'oauth', 'timestamp', extract(epoch from now() - interval '5 minutes')::bigint)))::text, true);
set local role authenticated;
select is(public.admin_gate(), 'ok', 'the latest sign-in method counts');
reset role;

-- Fresh sign-in in this session: 59 minutes ago is still recent (60-minute window).
select set_config('request.jwt.claims', pg_temp.session('33333333-3333-4333-8333-333333333333', interval '59 minutes'), true);
set local role authenticated;
select is(public.admin_gate(), 'ok', 'this session signed in 59 minutes ago: in');
select lives_ok($$ select public.admin_overview(30) $$, 'and the overview loads');
reset role;

-- ------------------------------------------------------------ A: the admin, signed in just now
select set_config('request.jwt.claims', pg_temp.session('11111111-1111-4111-8111-111111111111', interval '1 minute'), true);
set local role authenticated;

select is(public.admin_gate(), 'ok', 'admin with a fresh sign-in: in');

-- Overview (three people: every count of people is under 5, so it comes back null, "<5")
select is(public.admin_overview(30) -> 'people' -> 'total', 'null'::jsonb, 'sign-ups: 3 people is a small group, hidden');
select is(public.admin_overview(30) -> 'active' -> 'dau', 'null'::jsonb, 'active today: 2 people, hidden');
select is((select jsonb_agg(p ->> 'platform' order by p ->> 'platform') from jsonb_array_elements(public.admin_overview(30) -> 'platforms') as p),
  '["android", "ios", "web"]'::jsonb, 'split by platform (the 40-day-old open is left out)');
select is((select jsonb_agg(p -> 'people') from jsonb_array_elements(public.admin_overview(30) -> 'platforms') as p),
  '[null, null, null]'::jsonb, 'and each platform''s people are hidden');
select is(jsonb_array_length(public.admin_overview(30) -> 'daily'), 30, 'a 30-day daily-active series');
select is(jsonb_array_length(public.admin_overview(7) -> 'daily'), 7, 'a 7-day series for the 7-day range');
select throws_ok($$ select public.admin_overview(14) $$, 'FC090', null, 'only 7, 30 or 90 days');
select ok(public.admin_overview(90)::text !~ '22222222|asha@|bala@|chen@', 'the overview holds no ids or emails');

-- Errors (events, not people: exact)
select is((public.admin_errors(7) ->> 'total')::int, 2, 'errors in 7 days');
select is((public.admin_errors(30) ->> 'total')::int, 3, 'errors in 30 days (the 60-day-old one is left out)');
select is((public.admin_errors(30) -> 'groups' -> 0 ->> 'error_code') || '/' || (public.admin_errors(30) -> 'groups' -> 0 ->> 'screen')
          || '/' || (public.admin_errors(30) -> 'groups' -> 0 ->> 'count'), 'FC035/record_transaction/2', 'grouped by code, screen, platform and version');
select ok(public.admin_errors(90)::text !~ '22222222|user_id', 'errors hold no user ids');
select is(jsonb_array_length(public.admin_errors(30) -> 'daily'), 30, 'a 30-day error series');

-- Roma quality
select is((public.admin_roma_quality(30) -> 'ratings' ->> 'up')::int || '/' || (public.admin_roma_quality(30) -> 'ratings' ->> 'down')::int, '1/2', 'thumbs up and down');
select is(jsonb_array_length(public.admin_roma_quality(30) -> 'reasons'), 2, 'thumbs-down reasons');
select is((public.admin_roma_quality(30) -> 'spend' ->> 'month_usd')::numeric, 0.002::numeric, 'this month''s spend counts the settled call, not the released one');
select ok((public.admin_roma_quality(30) -> 'spend' ->> 'cap_usd') is not null, 'and the monthly cap');
select ok(public.admin_roma_quality(30)::text !~ '22222222|Q1', 'quality holds no ids or text');
select results_eq($$ select question, answer, reason from public.admin_roma_shared() $$,
  $$ values ('Q1 shared'::text, 'A1 shared'::text, 'wrong_numbers'::text) $$, 'only answers people shared');

-- Feedback inbox
select results_eq($$ select kind, rating, message, platform, status, email from public.admin_feedback_list(30) $$,
  $$ values ('bug'::text, 2::smallint, 'The add button is hard to reach'::text, 'android'::text, 'new'::text, 'bala@example.test'::text) $$,
  'feedback with the sender''s email');
select is((select count(*) from public.admin_feedback_list(30, p_kind => 'idea')), 0::bigint, 'filtered by kind');
select lives_ok($$ select public.admin_set_feedback_status((select id from public.admin_feedback_list(30) limit 1), 'done') $$, 'admin marks it done');
select is((select status from public.admin_feedback_list(30, p_status => 'done')), 'done', 'it is done');
select throws_ok($$ select public.admin_set_feedback_status((select id from public.admin_feedback_list(30) limit 1), 'deleted') $$, 'FC089', null, 'unknown status refused');
select throws_ok($$ select public.admin_set_feedback_status(gen_random_uuid(), 'seen') $$, 'FC089', null, 'unknown feedback refused');

reset role;

select * from finish();
rollback;
