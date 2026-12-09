-- pgTAP tests for in-app account deletion (migration 20261206120000_delete_my_account.sql).
-- Run with `supabase test db` (CI). Everything is rolled back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(21);

-- Users A and B (fictional). Sign-up gives each a profile and default categories.
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'asha@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'bala@example.test');

insert into public.accounts (id, user_id, kind, bank_type, name, currency, opening_balance_minor, opening_balance_date) values
  ('a0000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'bank', 'savings', 'Demo Bank', 'INR', 100000, '2024-01-01'),
  ('a0000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'bank', 'savings', 'Demo Bank', 'INR', 50000, '2024-01-01');

-- Rows in every public table that has a user_id column (or profiles.id) for one person.
create function pg_temp.rows_of(p_user uuid) returns bigint language plpgsql as $$
declare
  r record;
  n bigint;
  total bigint := 0;
begin
  for r in
    select c.table_name from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public' and c.column_name = 'user_id' and t.table_type = 'BASE TABLE'
  loop
    execute format('select count(*) from public.%I where user_id = $1', r.table_name) into n using p_user;
    total := total + n;
  end loop;
  return total + (select count(*) from public.profiles where id = p_user);
end;
$$;

-- ------------------------------------------------------------ privileges (1-3)
select ok(not has_function_privilege('anon', 'public.delete_my_account(text)', 'EXECUTE'), 'anon cannot call it');
select ok(has_function_privilege('authenticated', 'public.delete_my_account(text)', 'EXECUTE'), 'signed-in users can call it');
select is((select prosecdef from pg_proc where oid = 'public.delete_my_account(text)'::regprocedure), true, 'runs as definer (clients have no access to auth.users)');

-- ------------------------------------------------------------ A records some activity (4-9)
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok($$ select public.record_transaction('expense', 'e0000000-0000-4000-8000-000000000001', 2500, '2024-02-01',
  'a0000000-0000-4000-8000-000000000001', (select id from public.categories where kind = 'expense' and name = 'Groceries')) $$, 'A records an expense');
select lives_ok($$ insert into public.feedback (platform, app_version, kind, message) values ('web', '0.1.0', 'idea', 'Demo idea.') $$, 'A sends feedback');
select lives_ok($$ select public.note_app_open('web', '0.1.0') $$, 'A opens the app');
select lives_ok($$ select public.log_client_error('web', '0.1.0', 'transactions', 'FC001') $$, 'a failed save is logged');

reset role;
select ok(pg_temp.rows_of('11111111-1111-4111-8111-111111111111') > 5, 'A has rows in several tables');
select ok(pg_temp.rows_of('22222222-2222-4222-8222-222222222222') > 0, 'B has rows');

-- ------------------------------------------------------------ refusals (10-16)
select set_config('request.jwt.claims', '{"sub": "11111111-1111-4111-8111-111111111111", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.delete_my_account('delete') $$, 'FC079', null, 'the word must be DELETE exactly');
select throws_ok($$ select public.delete_my_account(null) $$, 'FC079', null, 'no word, no deletion');
reset role;

select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select throws_ok($$ select public.delete_my_account('DELETE') $$, '42501', null, 'anon is refused');
reset role;

-- Recent sign-in (FC080) is this session's sign-in (the JWT's amr, 20261210130000), not the
-- account's last_sign_in_at: no sign-in time in the token, then a session 16 minutes old while
-- A has just signed in on another device, are refused.
create function pg_temp.session(p_ago interval) returns text language sql as $$
  select (jsonb_build_object('sub', '11111111-1111-4111-8111-111111111111', 'role', 'authenticated')
         || case when p_ago is null then '{}'::jsonb
                 else jsonb_build_object('amr', jsonb_build_array(
                        jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now() - p_ago)::bigint))) end)::text;
$$;
update auth.users set last_sign_in_at = now() where id = '11111111-1111-4111-8111-111111111111';

select set_config('request.jwt.claims', pg_temp.session(null), true);
set local role authenticated;
select throws_ok($$ select public.delete_my_account('DELETE') $$, 'FC080', null, 'no sign-in time in the token: sign in again');
reset role;
select set_config('request.jwt.claims', pg_temp.session(interval '16 minutes'), true);
set local role authenticated;
select throws_ok($$ select public.delete_my_account('DELETE') $$, 'FC080', null, 'session signed in 16 minutes ago, fresh sign-in on another device: sign in again');
select throws_ok($$ select public.delete_my_account('delete') $$, 'FC079', null, 'the word is still checked first');
reset role;

select ok(exists (select 1 from auth.users where id = '11111111-1111-4111-8111-111111111111'), 'A still exists after the refusals');

-- ------------------------------------------------------------ A deletes their account (17-21)
-- A signs in again in this session.
select set_config('request.jwt.claims', pg_temp.session(interval '1 minute'), true);
set local role authenticated;
select lives_ok($$ select public.delete_my_account('DELETE') $$, 'A deletes their account after a fresh sign-in');
reset role;

select ok(not exists (select 1 from auth.users where id = '11111111-1111-4111-8111-111111111111'), 'A''s Auth user is gone');
select is(pg_temp.rows_of('11111111-1111-4111-8111-111111111111'), 0::bigint, 'none of A''s rows are left in any public table');
select ok(exists (select 1 from auth.users where id = '22222222-2222-4222-8222-222222222222'), 'B is untouched');
select is((select count(*) from public.accounts where user_id = '22222222-2222-4222-8222-222222222222'), 1::bigint, 'B''s data is untouched');

select * from finish();
rollback;
