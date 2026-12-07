-- Per-person rate limits for two web routes (14.6 security pass, owner 2026-12-07), kept in the
-- database like Roma's limits, so every server instance shares one count:
--   csv_export    GET /reports/export              at most 10 per person per rolling hour
--   delete_apple  POST /api/account/delete-apple   at most 5 per person per rolling hour
--
-- take_action_slot(action) records one attempt and returns true, or returns false (records
-- nothing) when the last hour already holds the limit; signed out: false. A transaction-scoped
-- advisory lock per person and action makes parallel calls count one by one. Each call also
-- removes that person's rows for that action older than a day, so the table stays small.
--
-- Users can't read or change the table (no grants, RLS on with no policies); they write only
-- through the function (SECURITY DEFINER, fixed search_path, auth.uid() only). Rows go with the
-- account (on delete cascade). No money or personal data: who, which action, when.

create table public.action_attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  action     text not null,
  created_at timestamptz not null default now(),

  constraint action_attempts_action check (action in ('csv_export', 'delete_apple'))
);

create index action_attempts_user_action_created_idx on public.action_attempts (user_id, action, created_at);

comment on table public.action_attempts is
  'Recent CSV exports and Apple-account deletion attempts per person, for rate limits. Written by take_action_slot(); not readable by users. Rows older than a day are removed on the next call.';

revoke all on table public.action_attempts from anon, authenticated;
alter table public.action_attempts enable row level security;

create function public.take_action_slot(p_action text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_limit integer := case p_action when 'csv_export' then 10 when 'delete_apple' then 5 end;
begin
  if v_limit is null then
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  if v_user is null then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('action_slot:' || v_user::text || ':' || p_action, 0));

  delete from public.action_attempts as a
   where a.user_id = v_user and a.action = p_action and a.created_at < pg_catalog.now() - interval '1 day';

  if (select count(*) from public.action_attempts as a
       where a.user_id = v_user and a.action = p_action and a.created_at > pg_catalog.now() - interval '1 hour') >= v_limit then
    return false;
  end if;

  insert into public.action_attempts (user_id, action) values (v_user, p_action);
  return true;
end;
$$;

comment on function public.take_action_slot(text) is
  'Rate limit: records one csv_export (10/hour) or delete_apple (5/hour) attempt for the signed-in person; false when over the limit or signed out.';

revoke all on function public.take_action_slot(text) from public, anon;
grant execute on function public.take_action_slot(text) to authenticated;
