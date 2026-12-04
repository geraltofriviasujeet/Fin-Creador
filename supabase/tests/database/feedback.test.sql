-- pgTAP tests for in-app feedback and Roma answer ratings (migration 20261204120000_feedback.sql).
-- Run with `supabase test db` (CI). Everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(45);

-- Users A and B (fictional). Sign-up gives each a profile.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'asha@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'bala@example.test');

-- One Roma conversation for A with one turn (demo text only).
insert into public.ai_conversations (id, user_id, title, turn_count) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'What did I spend last month?', 1);
insert into public.ai_messages (id, conversation_id, user_id, seq, question, answer, as_of) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   1, 'What did I spend last month?', 'You spent a demo amount last month.', date '2026-12-01');

-- ------------------------------------------------------------ structure and privileges
select ok((select relrowsecurity from pg_class where oid = 'public.feedback'::regclass), 'RLS is on for feedback');
select ok((select relrowsecurity from pg_class where oid = 'public.roma_feedback'::regclass), 'RLS is on for roma_feedback');
select policies_are('public', 'feedback', array['feedback_select_own', 'feedback_insert_own'], 'feedback: own insert and read only');
select policies_are('public', 'roma_feedback',
  array['roma_feedback_select_own', 'roma_feedback_insert_own', 'roma_feedback_update_own'], 'roma_feedback: own insert, read, update only');
select ok(not has_table_privilege('anon', 'public.feedback', 'SELECT') and not has_table_privilege('anon', 'public.feedback', 'INSERT')
          and not has_table_privilege('anon', 'public.roma_feedback', 'SELECT') and not has_table_privilege('anon', 'public.roma_feedback', 'INSERT'),
          'anon has no access');
select ok(not has_table_privilege('authenticated', 'public.feedback', 'UPDATE')
          and not has_table_privilege('authenticated', 'public.feedback', 'DELETE'), 'users cannot change or delete feedback');
select ok(not has_table_privilege('authenticated', 'public.roma_feedback', 'DELETE'), 'users cannot delete a Roma rating');
select ok(not has_column_privilege('authenticated', 'public.feedback', 'status', 'INSERT'), 'users cannot set the status');
select ok(not has_column_privilege('authenticated', 'public.roma_feedback', 'shared_snapshot', 'INSERT')
          and not has_column_privilege('authenticated', 'public.roma_feedback', 'shared_snapshot', 'UPDATE'), 'users cannot write the snapshot');
select ok(not has_column_privilege('authenticated', 'public.roma_feedback', 'message_id', 'UPDATE'), 'users cannot move a rating to another answer');
select ok(not has_function_privilege('anon', 'public.rate_roma_answer(uuid, text, text, text, boolean)', 'EXECUTE'), 'anon cannot rate');

-- ------------------------------------------------------------ A sends feedback
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok($$ insert into public.feedback (platform, app_version, kind, rating, message) values ('web', '0.1.0', 'idea', 5, '  A dark mode, please.  ') $$, 'A sends feedback');
select results_eq($$ select message, status, rating from public.feedback $$, $$ values ('A dark mode, please.'::text, 'new'::text, 5::smallint) $$,
  'trimmed, status new, A reads it back');
select lives_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('android', '1.0.0', 'bug', 'The chart is cut off.') $$, 'rating is optional');
select throws_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('ios', '1.0.0', 'bug', '   ') $$, 'FC076', null, 'an empty message is refused');
select throws_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('ios', '1.0.0', 'bug', repeat('a', 1001)) $$, 'FC076', null, 'over 1,000 characters is refused');
select throws_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('ios', '1.0.0', 'complaint', 'x') $$, '23514', null, 'an unknown kind is refused');
select throws_ok($$ insert into public.feedback (platform, app_version, kind, rating, message) values ('ios', '1.0.0', 'bug', 6, 'x') $$, '23514', null, 'a rating over 5 is refused');
select throws_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('desktop', '1.0.0', 'bug', 'x') $$, '23514', null, 'an unknown platform is refused');
select throws_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('web', '1.0 beta', 'bug', 'x') $$, '23514', null, 'a free-text version is refused');
select throws_ok($$ insert into public.feedback (platform, app_version, kind, message, status) values ('web', '0.1.0', 'bug', 'x', 'done') $$, '42501', null, 'status cannot be sent');
select throws_ok($$ insert into public.feedback (user_id, platform, app_version, kind, message) values ('22222222-2222-4222-8222-222222222222', 'web', '0.1.0', 'bug', 'x') $$,
  '42501', null, 'A cannot send as B');
select throws_ok($$ update public.feedback set message = 'changed' $$, '42501', null, 'A cannot edit feedback');
select throws_ok($$ delete from public.feedback $$, '42501', null, 'A cannot delete feedback');

-- Rate limit: A has 2 today; 8 more reach 10, the 11th is refused.
select lives_ok($$ insert into public.feedback (platform, app_version, kind, message) select 'web', '0.1.0', 'other', 'note ' || g from generate_series(1, 8) as g $$, 'up to 10 a day');
select is((select count(*) from public.feedback), 10::bigint, 'A has 10 today');
select throws_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('web', '0.1.0', 'other', 'one more') $$, 'FC075', null, 'the 11th today is refused');

-- Yesterday's sends don't count (moved back past the trigger, as the owner).
reset role;
update public.feedback set created_at = created_at - interval '2 days' where user_id = '11111111-1111-4111-8111-111111111111';
set local role authenticated;
select lives_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('web', '0.1.0', 'other', 'a new day') $$, 'a new day starts a new count');

-- ------------------------------------------------------------ A rates a Roma answer
select lives_ok($$ select public.rate_roma_answer('bbbbbbbb-0000-4000-8000-000000000001', 'up') $$, 'A rates an answer 👍');
select lives_ok($$ select public.rate_roma_answer('bbbbbbbb-0000-4000-8000-000000000001', 'down', 'too_long', ' Shorter please ') $$, 'A changes it to 👎 with a reason');
select results_eq($$ select rating, reason, comment, shared, shared_snapshot is null from public.roma_feedback $$,
  $$ values ('down'::text, 'too_long'::text, 'Shorter please'::text, false, true) $$, 'one row, changed; nothing shared by default');
select lives_ok($$ select public.rate_roma_answer('bbbbbbbb-0000-4000-8000-000000000001', 'down', 'wrong_numbers', null, true) $$, 'A shares the answer');
select results_eq($$ select shared_snapshot from public.roma_feedback $$,
  $$ values ('{"question": "What did I spend last month?", "answer": "You spent a demo amount last month."}'::jsonb) $$, 'only the question and answer are copied');
select lives_ok($$ select public.rate_roma_answer('bbbbbbbb-0000-4000-8000-000000000001', 'up', 'other', 'x', true) $$, 'back to 👍');
select results_eq($$ select count(*), bool_and(reason is null and comment is null and not shared and shared_snapshot is null) from public.roma_feedback $$,
  $$ values (1::bigint, true) $$, 'a 👍 keeps one row and clears the reason, comment and snapshot');
select throws_ok($$ select public.rate_roma_answer('bbbbbbbb-0000-4000-8000-000000000001', 'down', 'other', repeat('a', 301)) $$, 'FC078', null, 'a comment over 300 characters is refused');
select throws_ok($$ select public.rate_roma_answer('bbbbbbbb-0000-4000-8000-000000000001', 'down', 'rude') $$, '23514', null, 'an unknown reason is refused');
select throws_ok($$ update public.roma_feedback set shared_snapshot = '{"question": "forged"}' $$, '42501', null, 'A cannot write the snapshot');
select throws_ok($$ delete from public.roma_feedback $$, '42501', null, 'A cannot delete a rating');

-- ------------------------------------------------------------ B: no access to A's rows
select set_config('request.jwt.claims', '{"sub": "22222222-2222-4222-8222-222222222222", "role": "authenticated"}', true);
select is((select count(*) from public.feedback), 0::bigint, 'B cannot read A''s feedback');
select is((select count(*) from public.roma_feedback), 0::bigint, 'B cannot read A''s ratings');
select throws_ok($$ select public.rate_roma_answer('bbbbbbbb-0000-4000-8000-000000000001', 'down', null, null, true) $$, 'FC077', null, 'B cannot rate (or copy) A''s answer');
select lives_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('ios', '1.0.0', 'praise', 'Nice app.') $$, 'A''s limit does not affect B');

-- ------------------------------------------------------------ the conversation is deleted
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
select lives_ok($$ select public.rate_roma_answer('bbbbbbbb-0000-4000-8000-000000000001', 'down', 'not_helpful', null, true) $$, 'A shares again');
delete from public.ai_conversations where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select results_eq($$ select message_id is null, rating, shared, shared_snapshot is null from public.roma_feedback $$,
  $$ values (true, 'down'::text, false, true) $$, 'deleting the conversation clears the shared text; the rating stays');

reset role;
select * from finish();
rollback;
