-- Usage and failure signals (owner brief 2026-12-04, 14.0e), for the Sprint 15 admin dashboard.
-- No personal financial data: never amounts, names, notes, account numbers, statement content
-- or Roma text. Only which app, which version, where it failed and the error code.
--
-- app_activity_days: one row per person per platform per local day (the person's time zone) the
--   app was opened or the web loaded, so daily history is kept. note_app_open() inserts today's
--   row; another open the same day changes only app_version, and only if it differs (a
--   same-day update to a new build is recorded).
--
-- client_errors: one row per failed save, sign-in, sign-up, password reset or Roma request.
--   `screen` is where it failed: the table or database function of the save, or sign_in /
--   sign_up / password_reset / roma. `error_code` is our FC code, a Postgres code or a short
--   error name. Both are checked against strict patterns, so free text can't be stored.
--   user_id is null when nobody is signed in (a failed sign-in). log_client_error() writes it;
--   at most 200 rows per person per day and 1,000 signed-out rows per hour are kept, the rest
--   are dropped quietly.
--
-- Users can't read, change or delete either table (no grants, RLS on with no policies); they
-- write only through the two functions below (SECURITY DEFINER, fixed search_path, auth.uid()
-- only, nothing else from the session).
--
-- Retention: 90 days. prune_app_signals() deletes older rows; it is not scheduled yet (no
-- cron in this sprint: owner, 2026-12-04). Run it by hand from the SQL editor until Sprint 15
-- adds the daily job.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.app_activity_days (
  user_id     uuid not null references auth.users (id) on delete cascade,
  platform    text not null,
  day         date not null,
  app_version text not null,

  primary key (user_id, platform, day),
  constraint app_activity_days_platform check (platform in ('web', 'android', 'ios')),
  constraint app_activity_days_app_version check (app_version ~ '^[0-9A-Za-z.+-]{1,32}$')
);

create index app_activity_days_day_idx on public.app_activity_days (day);

comment on table public.app_activity_days is
  'Each local day a person opened the app, per platform, with the version (the latest that day). Written by note_app_open(); not readable by users. Kept 90 days.';

create table public.client_errors (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users (id) on delete cascade,
  platform    text not null,
  app_version text not null,
  screen      text not null,
  error_code  text not null,
  created_at  timestamptz not null default now(),

  constraint client_errors_platform check (platform in ('web', 'android', 'ios')),
  constraint client_errors_app_version check (app_version ~ '^[0-9A-Za-z.+-]{1,32}$'),
  constraint client_errors_screen check (screen ~ '^[a-z][a-z0-9_]{0,59}$'),
  constraint client_errors_code check (error_code ~ '^[A-Za-z0-9_]{1,40}$')
);

create index client_errors_created_idx on public.client_errors (created_at);
create index client_errors_user_created_idx on public.client_errors (user_id, created_at);

comment on table public.client_errors is
  'Failed saves, sign-ins and Roma requests: platform, version, where and the error code only. Written by log_client_error(); not readable by users. Kept 90 days.';

revoke all on table public.app_activity_days, public.client_errors from anon, authenticated;
alter table public.app_activity_days enable row level security;
alter table public.client_errors enable row level security;

-- ---------------------------------------------------------------------------
-- Writers
-- ---------------------------------------------------------------------------

-- The app was opened (phone) or loaded (web): today's row, or a newer build on today's row.
create function public.note_app_open(p_platform text, p_app_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_today date;
begin
  if v_user is null then
    return;
  end if;
  v_today := public.user_local_today(v_user);
  insert into public.app_activity_days as a (user_id, platform, day, app_version)
  values (v_user, p_platform, v_today, p_app_version)
  on conflict (user_id, platform, day) do update
    set app_version = excluded.app_version
    where a.app_version is distinct from excluded.app_version;
end;
$$;

-- One failed request. Returns false when it was dropped (over the caps).
create function public.log_client_error(p_platform text, p_app_version text, p_screen text, p_error_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is not null then
    if (select count(*) from public.client_errors as e
         where e.user_id = v_user and e.created_at > pg_catalog.now() - interval '1 day') >= 200 then
      return false;
    end if;
  elsif (select count(*) from public.client_errors as e
          where e.user_id is null and e.created_at > pg_catalog.now() - interval '1 hour') >= 1000 then
    return false;
  end if;
  insert into public.client_errors (user_id, platform, app_version, screen, error_code)
  values (v_user, p_platform, p_app_version, p_screen, p_error_code);
  return true;
end;
$$;

-- Deletes rows older than 90 days. Not callable by clients; not scheduled yet (see above).
create function public.prune_app_signals()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_errors   integer;
  v_activity integer;
begin
  delete from public.client_errors where created_at < pg_catalog.now() - interval '90 days';
  get diagnostics v_errors = row_count;
  delete from public.app_activity_days where day < (pg_catalog.now() - interval '90 days')::date;
  get diagnostics v_activity = row_count;
  return v_errors + v_activity;
end;
$$;

revoke execute on function public.note_app_open(text, text) from public, anon;
grant execute on function public.note_app_open(text, text) to authenticated;
revoke execute on function public.log_client_error(text, text, text, text) from public;
grant execute on function public.log_client_error(text, text, text, text) to anon, authenticated;
revoke execute on function public.prune_app_signals() from public, anon, authenticated;
