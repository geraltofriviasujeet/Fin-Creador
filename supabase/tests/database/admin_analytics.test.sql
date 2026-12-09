-- pgTAP tests for the 15a-2 admin analytics (migration 20261212120000_admin_analytics.sql):
-- small groups hidden, the funnel, weekly cohorts, stickiness, feature use and feedback.
-- Run with `supabase test db` (CI). Everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(39);

-- The admin signed up 200 days ago (outside every range). U1–U6 signed up 10 days ago: U1–U5
-- by email, U6 with Google. Every profile is in Asia/Kolkata (the default).
insert into auth.users (id, email, created_at, raw_app_meta_data) values
  ('a0000000-0000-4000-8000-000000000000', 'admin@example.test', now() - interval '200 days', '{"provider": "email"}'),
  ('a0000000-0000-4000-8000-000000000001', 'u1@example.test', now() - interval '10 days', '{"provider": "email"}'),
  ('a0000000-0000-4000-8000-000000000002', 'u2@example.test', now() - interval '10 days', '{"provider": "email"}'),
  ('a0000000-0000-4000-8000-000000000003', 'u3@example.test', now() - interval '10 days', '{"provider": "email"}'),
  ('a0000000-0000-4000-8000-000000000004', 'u4@example.test', now() - interval '10 days', '{"provider": "email"}'),
  ('a0000000-0000-4000-8000-000000000005', 'u5@example.test', now() - interval '10 days', '{"provider": "email"}'),
  ('a0000000-0000-4000-8000-000000000006', 'u6@example.test', now() - interval '10 days', '{"provider": "google"}');
insert into public.admins (user_id) values ('a0000000-0000-4000-8000-000000000000');

-- U1–U5: active on their day 1, day 7 and today (web for the first, android after). U6: never.
-- The admin: active today.
insert into public.app_activity_days (user_id, platform, day, app_version)
select u.id, x.platform, x.day, '1.0.0'
  from auth.users as u
 cross join lateral (
   values ('web', ((u.created_at at time zone 'Asia/Kolkata')::date + 1)),
          ('android', ((u.created_at at time zone 'Asia/Kolkata')::date + 7)),
          ('android', (now() at time zone 'Asia/Kolkata')::date)
 ) as x (platform, day)
 where u.email ~ '^u[1-5]@';
insert into public.app_activity_days (user_id, platform, day, app_version) values
  ('a0000000-0000-4000-8000-000000000000', 'web', (now() at time zone 'Asia/Kolkata')::date, 'abc123');

-- U1–U5 made a cash account and sent feedback (rating 4). U1 asked Roma once.
insert into public.accounts (user_id, kind, name, currency, opening_balance_minor, opening_balance_date)
select u.id, 'cash', 'Cash', 'INR', 0, (now() at time zone 'Asia/Kolkata')::date from auth.users as u where u.email ~ '^u[1-5]@';
insert into public.feedback (user_id, platform, app_version, kind, rating, message)
select u.id, 'android', '1.0.0', 'idea', 4, 'An idea' from auth.users as u where u.email ~ '^u[1-5]@';
insert into public.roma_usage (user_id, provider, model, status, reserved_usd, input_tokens, output_tokens, cost_usd, created_at, ended_at) values
  ('a0000000-0000-4000-8000-000000000001', 'test', 'test-model', 'settled', 0.01, 100, 50, 0.002, now() - interval '4 seconds', now());

-- ------------------------------------------------------------ helpers
select is(public.admin_k(0), 0::bigint, 'zero people is shown');
select is(public.admin_k(4), null::bigint, '4 people is hidden');
select is(public.admin_k(5), 5::bigint, '5 people is shown');
select is(public.admin_pct(5, 10), 50.0, 'a share of 5 in 10');
select is(public.admin_pct(3, 10), null::numeric, 'a share of 3 people is hidden (it gives the 3 away)');
select is(public.admin_pct(0, 10), 0.0, 'none of 10 is shown');
select is(public.admin_pct(4, 4), null::numeric, 'a base under 5 is hidden');
select is(public.admin_signup_method('{"provider": "apple"}'), 'apple', 'Apple sign-up');
select is(public.admin_signup_method(null), 'email', 'no provider: email');

-- ------------------------------------------------------------ privileges
select ok(not has_function_privilege('authenticated', 'public.admin_k(bigint)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.admin_pct(bigint, bigint)', 'EXECUTE')
          and not has_function_privilege('authenticated', 'public.admin_tz()', 'EXECUTE'), 'helpers are not callable');
select ok(not has_function_privilege('anon', 'public.admin_users(integer)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.admin_engagement(integer)', 'EXECUTE')
          and not has_function_privilege('anon', 'public.admin_feedback_summary(integer)', 'EXECUTE'), 'signed out: no new reader');

-- ------------------------------------------------------------ not an admin
select set_config('request.jwt.claims', jsonb_build_object('sub', 'a0000000-0000-4000-8000-000000000001', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text, true);
set local role authenticated;
select throws_ok($$ select public.admin_users(30) $$, 'FC087', null, 'non-admin: users is not found');
select throws_ok($$ select public.admin_engagement(30) $$, 'FC087', null, 'non-admin: engagement is not found');
select throws_ok($$ select public.admin_feedback_summary(30) $$, 'FC087', null, 'non-admin: feedback summary is not found');
reset role;

-- ------------------------------------------------------------ the admin
select set_config('request.jwt.claims', jsonb_build_object('sub', 'a0000000-0000-4000-8000-000000000000', 'role', 'authenticated',
  'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text, true);
set local role authenticated;

select throws_ok($$ select public.admin_users(1) $$, 'FC090', null, 'an unknown range is refused');

-- Sign-ups
select is((public.admin_users(30) -> 'signups' ->> 'total')::int, 6, 'six sign-ups in 30 days (the admin''s is older)');
select is(public.admin_users(7) -> 'signups' -> 'total', '0'::jsonb, 'none in the last 7 days');
select is((select jsonb_object_agg(m ->> 'method', m -> 'people') from jsonb_array_elements(public.admin_users(30) -> 'signups' -> 'methods') as m),
  '{"email": 5, "google": null}'::jsonb, 'by method: 5 by email, Google under 5');
select is((select jsonb_object_agg(p ->> 'platform', p -> 'people') from jsonb_array_elements(public.admin_users(30) -> 'signups' -> 'platforms') as p),
  '{"web": 5, "unknown": null}'::jsonb, 'by first platform: web for 5, unknown under 5');
select is(jsonb_array_length(public.admin_users(90) -> 'signups' -> 'daily'), 90, 'a daily series for the range');

-- Funnel
select is(public.admin_users(30) -> 'funnel' -> 'signed_up', '6'::jsonb, 'funnel: 6 signed up');
select is(public.admin_users(30) -> 'funnel' -> 'tour', '{"tracked": false}'::jsonb, 'finishing the tour is not tracked');
select is(public.admin_users(30) -> 'funnel' -> 'account', '{"people": 5, "pct": 83.3}'::jsonb, 'first account: 5 of 6');
select is(public.admin_users(30) -> 'funnel' -> 'expense_24h', '{"people": 0, "pct": 0.0}'::jsonb, 'first expense in 24 hours: none');
select is(public.admin_users(30) -> 'funnel' -> 'active_day7', '{"base": 6, "people": 5, "pct": 83.3}'::jsonb, 'active on day 7: 5 of 6');

-- Cohorts
select is(jsonb_array_length(public.admin_users(30) -> 'cohorts'), 1, 'one weekly cohort');
select is(public.admin_users(30) -> 'cohorts' -> 0 -> 'size', '6'::jsonb, 'of 6 people');
select is(public.admin_users(30) -> 'cohorts' -> 0 -> 'd1', '{"ready": true, "pct": 83.3}'::jsonb, 'D1 83.3%');
select is(public.admin_users(30) -> 'cohorts' -> 0 -> 'd7', '{"ready": true, "pct": 83.3}'::jsonb, 'D7 83.3%');
select is(public.admin_users(30) -> 'cohorts' -> 0 -> 'd30', '{"ready": false, "pct": null}'::jsonb, 'D30 not reached yet');

-- Active now
select is(public.admin_users(30) -> 'active' -> 'dau', '6'::jsonb, 'six active today');
select is(public.admin_users(30) -> 'active' -> 'stickiness', '8.9'::jsonb, 'stickiness: 16 person-days ÷ 30 ÷ 6 people');
select is(public.admin_users(30) -> 'inactive_14d', '0'::jsonb, 'nobody older than 14 days is inactive');
select is(public.admin_users(30) -> 'deletions', '{"tracked": false}'::jsonb, 'deletions are not tracked');
select ok(public.admin_users(90)::text !~ 'a0000000|@example', 'users holds no ids or emails');

-- Engagement
select is((select jsonb_object_agg(f ->> 'feature', f - 'feature') from jsonb_array_elements(public.admin_engagement(30) -> 'features') as f
            where f ->> 'feature' in ('feedback', 'roma', 'expenses', 'app_lock')),
  '{"feedback": {"tracked": true, "people": 5, "pct": 83.3}, "roma": {"tracked": true, "people": null, "pct": null},
    "expenses": {"tracked": true, "people": 0, "pct": 0.0}, "app_lock": {"tracked": false}}'::jsonb,
  'feature use among the 6 active: feedback 5, Roma under 5, no expenses, app lock not tracked');
select is(jsonb_array_length(public.admin_engagement(7) -> 'entries'), 7, 'entries per day for the range');

-- Feedback summary
select is(public.admin_feedback_summary(30) - 'today' - 'from' - 'daily' - 'statuses',
  '{"messages": 5, "senders": 5, "avg_rating": 4.0, "kinds": [{"kind": "idea", "count": 5}]}'::jsonb, 'feedback in the range');

-- Roma answer time
select is((public.admin_roma_quality(30) -> 'latency' ->> 'p50_ms')::int, 4000, 'answer time p50 from reserve to settle');

reset role;

select * from finish();
rollback;
