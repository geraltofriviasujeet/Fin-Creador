-- pgTAP tests for the 15a-2c signals (migration 20261212140000_admin_signals.sql): welcome
-- finished, account deletions per day, app lock and reminders on the app-open row, the Roma
-- outcome, and admin_signals. Run with `supabase test db` (CI). Everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;

-- The web server's ledger key (20261212150000_model_ledger_key.sql): a test value, hashed as on a project.
insert into public.model_ledger_keys (secret_sha256) values (encode(sha256(convert_to('test-ledger-key-0123456789abcdef0123456789', 'UTF8')), 'hex'));

select plan(31);

-- The admin (signed up long ago) and P1–P6, who signed up 3 days ago.
insert into auth.users (id, email, created_at) values
  ('50000000-0000-4000-8000-000000000000', 'signals-admin@example.test', now() - interval '200 days');
insert into auth.users (id, email, created_at)
select ('50000000-0000-4000-8000-00000000000' || g)::uuid, 'signals-p' || g || '@example.test', now() - interval '3 days'
  from generate_series(1, 6) as g;
insert into public.admins (user_id) values ('50000000-0000-4000-8000-000000000000');

create function pg_temp.as_user(p_user uuid) returns text language sql as $$
  select jsonb_build_object('sub', p_user, 'role', 'authenticated',
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text;
$$;

-- ------------------------------------------------------------ privileges
select ok(not has_table_privilege('authenticated', 'public.account_deletions_daily', 'SELECT')
          and not has_table_privilege('anon', 'public.account_deletions_daily', 'SELECT'), 'nobody reads the deletion counts');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'welcome_finished_at', 'UPDATE'), 'clients cannot set welcome_finished_at');
select ok(not has_function_privilege('anon', 'public.note_welcome_finished()', 'EXECUTE')
          and not has_function_privilege('anon', 'public.admin_signals(integer)', 'EXECUTE'), 'signed out: none of the new functions');
select hasnt_function('public', 'roma_note_outcome', 'no separate call can set an outcome');
select hasnt_function('public', 'roma_settle_request', array['uuid', 'integer', 'integer', 'numeric'], 'the four-argument settle is replaced (no ambiguous overload)');

-- ------------------------------------------------------------ welcome finished (P1–P5)
select set_config('request.jwt.claims', pg_temp.as_user('50000000-0000-4000-8000-000000000001'), true);
set local role authenticated;
select lives_ok($$ select public.note_welcome_finished() $$, 'P1 reaches the last welcome card');
reset role;
select ok((select welcome_finished_at from public.profiles where id = '50000000-0000-4000-8000-000000000001') is not null, 'its time is stored');
update public.profiles set welcome_finished_at = '2026-01-01T00:00:00Z' where id = '50000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claims', pg_temp.as_user('50000000-0000-4000-8000-000000000001'), true);
set local role authenticated;
select public.note_welcome_finished();
reset role;
select is((select welcome_finished_at from public.profiles where id = '50000000-0000-4000-8000-000000000001'), '2026-01-01T00:00:00Z'::timestamptz, 'only the first time counts');
update public.profiles set welcome_finished_at = now()
 where id in ('50000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000005');

-- ------------------------------------------------------------ app lock and reminders
select set_config('request.jwt.claims', pg_temp.as_user('50000000-0000-4000-8000-000000000001'), true);
set local role authenticated;
select lives_ok($$ select public.note_app_open('android', '1.1.0', true, false) $$, 'the phone sends both settings');
select lives_ok($$ select public.note_app_open('android', '1.1.0') $$, 'an older build sends none');
reset role;
select is((select app_lock_on::text || '/' || reminders_on::text from public.app_activity_days
            where user_id = '50000000-0000-4000-8000-000000000001' and platform = 'android'), 'true/false', 'a call without settings keeps today''s');
select set_config('request.jwt.claims', pg_temp.as_user('50000000-0000-4000-8000-000000000001'), true);
set local role authenticated;
select lives_ok($$ select public.note_app_open('android', '1.1.0', true, true) $$, 'reminders turned on the same day');
select lives_ok($$ select public.note_app_open('web', 'abc123') $$, 'the web sends none');
reset role;
select is((select reminders_on from public.app_activity_days
            where user_id = '50000000-0000-4000-8000-000000000001' and platform = 'android'), true, 'the latest setting is kept');
select is((select app_lock_on from public.app_activity_days
            where user_id = '50000000-0000-4000-8000-000000000001' and platform = 'web'), null::boolean, 'web rows have no setting');
-- P2–P5 report lock on, reminders off; P6 lock off, reminders off (6 reporting phones in all).
insert into public.app_activity_days (user_id, platform, day, app_version, app_lock_on, reminders_on)
select u.id, 'ios', public.user_local_today(u.id), '1.1.0', u.email !~ 'p6@', false
  from auth.users as u where u.email ~ '^signals-p[2-6]@';

-- ------------------------------------------------------------ Roma outcome, written with the settle
insert into public.roma_usage (id, user_id, provider, model, status, reserved_usd) values
  ('5a000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'test', 'test-model', 'reserved', 0.01),
  ('5a000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 'test', 'test-model', 'reserved', 0.01);
insert into public.roma_usage (id, user_id, provider, model, status, reserved_usd, input_tokens, output_tokens, cost_usd, ended_at) values
  ('5a000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000001', 'test', 'test-model', 'released', 0.01, null, null, null, now()),
  ('5a000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000002', 'test', 'test-model', 'settled', 0.01, 10, 5, 0.001, now());
select set_config('request.jwt.claims', pg_temp.as_user('50000000-0000-4000-8000-000000000001'), true);
set local role authenticated;
select is(public.server_roma_settle_request('test-ledger-key-0123456789abcdef0123456789', '5a000000-0000-4000-8000-000000000001', 10, 5, 0.001, 'answered'), true, 'settled as answered');
select is(public.server_roma_settle_request('test-ledger-key-0123456789abcdef0123456789', '5a000000-0000-4000-8000-000000000001', 10, 5, 0.001, 'error'), false, 'a question settles once: its outcome can''t be changed');
select is(public.server_roma_settle_request('test-ledger-key-0123456789abcdef0123456789', '5a000000-0000-4000-8000-000000000002', 10, 5, 0.001, 'held_back'), true, 'settled as held back');
select is(public.server_roma_settle_request('test-ledger-key-0123456789abcdef0123456789', '5a000000-0000-4000-8000-000000000003', 10, 5, 0.001, 'error'), false, 'a released question gets none');
select is(public.server_roma_settle_request('test-ledger-key-0123456789abcdef0123456789', '5a000000-0000-4000-8000-000000000004', 10, 5, 0.001, 'refused'), false, 'not someone else''s question');
select throws_ok($$ select public.server_roma_settle_request('test-ledger-key-0123456789abcdef0123456789', '5a000000-0000-4000-8000-000000000002', 10, 5, 0.001, 'the answer text') $$, '22023', null, 'a code only');
reset role;
select is((select outcome from public.roma_usage where id = '5a000000-0000-4000-8000-000000000001'), 'answered', 'the first outcome is kept');

-- ------------------------------------------------------------ deletions
select set_config('request.jwt.claims', pg_temp.as_user('50000000-0000-4000-8000-000000000006'), true);
set local role authenticated;
select lives_ok($$ select public.delete_my_account('DELETE') $$, 'P6 deletes their account');
reset role;
select is((select count from public.account_deletions_daily where day = (now() at time zone 'UTC')::date), 1, 'today''s count is one');
select is((select count(*) from public.account_deletions_daily), 1::bigint, 'and nothing else is kept about it');
select set_config('request.jwt.claims', pg_temp.as_user('50000000-0000-4000-8000-000000000005'), true);
set local role authenticated;
select throws_ok($$ select public.delete_my_account('yes') $$, 'FC079', null, 'a refused deletion counts nothing');
reset role;
select is((select count from public.account_deletions_daily where day = (now() at time zone 'UTC')::date), 1, 'still one');

-- ------------------------------------------------------------ the admin reader
select set_config('request.jwt.claims', pg_temp.as_user('50000000-0000-4000-8000-000000000000'), true);
set local role authenticated;
-- P6 is gone: 5 sign-ups in the range, all 5 reached the last card.
select is(public.admin_signals(30) -> 'tour', '{"people": 5, "pct": 100.0}'::jsonb, 'tour finished: 5 of 5 sign-ups');
-- 5 reporting phones (P6 deleted): lock on for P1–P5; reminders on for P1 only.
select is(public.admin_signals(30) -> 'settings', '{"reporting": 5, "app_lock": {"people": 5, "pct": 100.0}, "reminders": {"people": null, "pct": null}}'::jsonb,
  'app lock on for 5 of 5; reminders on for fewer than 5');
select is((select jsonb_agg(w -> 'count') from jsonb_array_elements(public.admin_signals(7) -> 'deletions') as w where w -> 'count' is distinct from '0'::jsonb),
  '[null]'::jsonb, 'one deletion this week shows as under 5');
select is(public.admin_signals(30) -> 'roma', '{"answered": 1, "held_back": 1, "refused": 0, "error": 0, "not_recorded": 1}'::jsonb, 'Roma outcomes; P2''s question has none recorded, the released one is left out');
reset role;

select * from finish();
rollback;
