-- Sprint 15a: the admin "Command Centre", our own data (owner brief 2026-12-09). Web only, at
-- /admin, linked from nowhere in the app.
--
-- Who is an admin: a row in public.admins, inserted by the owner in the SQL editor:
--   insert into public.admins (user_id) select id from auth.users where email = '<your email>';
-- No email is written in code. Clients can't read or change the table (RLS on, no policies, no
-- grants), so nobody can list the admins or make themselves one.
--
-- What an admin sees: totals, and what people chose to send to the builder (feedback, with the
-- sender's email so it can be answered; Roma answers they ticked "Share with the builder").
-- Never anyone's accounts, balances, transactions or Roma conversations. Every read is a
-- SECURITY DEFINER function below that returns counts, or those sent items only, and checks
-- the caller first (admin_assert):
--   FC087 not an admin (or signed out). The web answers 404, as if /admin didn't exist.
--   FC088 an admin whose last sign-in (auth.users last_sign_in_at; a token refresh doesn't
--         change it) is more than 15 minutes old: sign in again, as for account deletion.
--   FC089 feedback status change: no such feedback, or an unknown status.
-- admin_gate() is the one check that doesn't need a recent sign-in: it tells the web whether
-- to show the admin area ('ok') or the sign-in-again step ('reauth'), and FC087 to others.
--
-- Days: the admin's own day (profile time zone, user_local_today), the last 30 days ending
-- today. app_activity_days rows are already each person's local day. Roma spend is this UTC
-- calendar month (how the provider bills and how roma_begin_request counts the cap).
--
-- Also: prune_app_signals() (90-day retention of app_activity_days and client_errors) now runs
-- daily by pg_cron at 20:45 UTC (02:15 IST). pg_cron is on every Supabase plan and was created
-- by 20261027180000_price_refresh.sql.

-- ---------------------------------------------------------------------------
-- Admins
-- ---------------------------------------------------------------------------

create table public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.admins is
  'Who can open /admin. Rows are added by the owner in the SQL editor. No client access.';

revoke all on table public.admins from anon, authenticated;
alter table public.admins enable row level security;

-- ---------------------------------------------------------------------------
-- The checks
-- ---------------------------------------------------------------------------

-- Raises FC087 unless the caller is an admin, then FC088 unless they signed in in the last 15
-- minutes. Called by every admin function; not callable by clients.
create function public.admin_assert()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not exists (select 1 from public.admins as a where a.user_id = v_user) then
    raise exception 'Not found' using errcode = 'FC087';
  end if;
  if coalesce((select u.last_sign_in_at from auth.users as u where u.id = v_user), '-infinity')
       < pg_catalog.now() - interval '15 minutes' then
    raise exception 'Please sign in again' using errcode = 'FC088';
  end if;
end;
$$;

-- 'ok' or 'reauth' for an admin; FC087 for everyone else.
create function public.admin_gate()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  return 'ok';
exception
  when sqlstate 'FC088' then
    return 'reauth';
end;
$$;

-- ---------------------------------------------------------------------------
-- Overview: sign-ups and active people
-- ---------------------------------------------------------------------------

create function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
begin
  perform public.admin_assert();
  v_today := public.user_local_today(auth.uid());

  return pg_catalog.jsonb_build_object(
    'today', v_today,
    'signups', (
      select pg_catalog.jsonb_build_object(
        'total', count(*),
        'last7', count(*) filter (where u.created_at >= pg_catalog.now() - interval '7 days'),
        'last30', count(*) filter (where u.created_at >= pg_catalog.now() - interval '30 days')
      )
      from auth.users as u
    ),
    'active', (
      select pg_catalog.jsonb_build_object(
        'today', count(distinct a.user_id) filter (where a.day >= v_today),
        'last7', count(distinct a.user_id) filter (where a.day > v_today - 7),
        'last30', count(distinct a.user_id)
      )
      from public.app_activity_days as a
      where a.day > v_today - 30
    ),
    'platforms', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.platform), '[]'::jsonb)
      from (
        select a.platform,
               count(distinct a.user_id) filter (where a.day >= v_today) as today,
               count(distinct a.user_id) filter (where a.day > v_today - 7) as last7,
               count(distinct a.user_id) as last30
          from public.app_activity_days as a
         where a.day > v_today - 30
         group by a.platform
      ) as p
    ),
    'versions', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(v) order by v.users desc, v.platform, v.app_version), '[]'::jsonb)
      from (
        select a.platform, a.app_version, count(distinct a.user_id) as users
          from public.app_activity_days as a
         where a.day > v_today - 7
         group by a.platform, a.app_version
         order by users desc
         limit 50
      ) as v
    ),
    'daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object(
                 'day', d.day,
                 'count', (select count(distinct a.user_id) from public.app_activity_days as a where a.day = d.day)
               ) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, 29) as g) as d
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Feedback inbox (what people sent to the builder)
-- ---------------------------------------------------------------------------

-- Newest first; filters by kind and status; p_before pages back (created_at of the last row).
create function public.admin_feedback_list(
  p_kind text default null,
  p_status text default null,
  p_before timestamptz default null,
  p_limit integer default 50
)
returns table (
  id          uuid,
  kind        text,
  rating      smallint,
  message     text,
  platform    text,
  app_version text,
  status      text,
  created_at  timestamptz,
  email       text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  return query
    select f.id, f.kind, f.rating, f.message, f.platform, f.app_version, f.status, f.created_at, u.email::text
      from public.feedback as f
      left join auth.users as u on u.id = f.user_id
     where (p_kind is null or f.kind = p_kind)
       and (p_status is null or f.status = p_status)
       and (p_before is null or f.created_at < p_before)
     order by f.created_at desc, f.id
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- Marks one message new / seen / done.
create function public.admin_set_feedback_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  if p_status is null or p_status not in ('new', 'seen', 'done') then
    raise exception 'Unknown feedback status' using errcode = 'FC089';
  end if;
  update public.feedback set status = p_status where id = p_id;
  if not found then
    raise exception 'Feedback not found' using errcode = 'FC089';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Roma quality
-- ---------------------------------------------------------------------------

-- Ratings (by when they were last set), 👎 reasons, questions a day, and this month's spend
-- against the global cap (roma_settings.monthly_budget_usd, counted as roma_begin_request does).
create function public.admin_roma_quality()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today       date;
  v_tz          text;
  v_month_start timestamptz := pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'UTC') at time zone 'UTC';
begin
  perform public.admin_assert();
  v_today := public.user_local_today(auth.uid());
  v_tz := coalesce((select p.time_zone from public.profiles as p where p.id = auth.uid()), 'Asia/Kolkata');

  return pg_catalog.jsonb_build_object(
    'ratings', (
      select pg_catalog.jsonb_build_object(
        'up7', count(*) filter (where r.rating = 'up' and r.updated_at >= pg_catalog.now() - interval '7 days'),
        'down7', count(*) filter (where r.rating = 'down' and r.updated_at >= pg_catalog.now() - interval '7 days'),
        'up30', count(*) filter (where r.rating = 'up'),
        'down30', count(*) filter (where r.rating = 'down')
      )
      from public.roma_feedback as r
      where r.updated_at >= pg_catalog.now() - interval '30 days'
    ),
    'reasons', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.count desc, x.reason), '[]'::jsonb)
      from (
        select coalesce(r.reason, 'none') as reason, count(*) as count
          from public.roma_feedback as r
         where r.rating = 'down' and r.updated_at >= pg_catalog.now() - interval '30 days'
         group by 1
      ) as x
    ),
    'daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object(
                 'day', d.day,
                 'count', (
                   select count(*) from public.roma_usage as u
                    where u.status <> 'released'
                      and (u.created_at at time zone v_tz)::date = d.day
                 )
               ) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, 29) as g) as d
    ),
    'spend', pg_catalog.jsonb_build_object(
      'month_usd', (
        select coalesce(sum(public.roma_counted_usd(u)), 0)
          from public.roma_usage as u
         where u.created_at >= v_month_start
      ),
      'cap_usd', (select s.monthly_budget_usd from public.roma_settings as s limit 1)
    )
  );
end;
$$;

-- Answers people chose to share ("Share this answer with the builder"), newest first. Only
-- rows still shared with their snapshot; nothing about who sent them.
create function public.admin_roma_shared(p_limit integer default 50)
returns table (
  id        uuid,
  question  text,
  answer    text,
  reason    text,
  comment   text,
  shared_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  return query
    select r.id, r.shared_snapshot ->> 'question', r.shared_snapshot ->> 'answer', r.reason, r.comment, r.updated_at
      from public.roma_feedback as r
     where r.shared and r.shared_snapshot is not null
     order by r.updated_at desc, r.id
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- ---------------------------------------------------------------------------
-- Errors
-- ---------------------------------------------------------------------------

-- client_errors in the last 7 / 30 days, by code, screen, platform and version (the 100 most
-- frequent), by platform, and a count per day.
create function public.admin_errors()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_tz    text;
  v_since timestamptz := pg_catalog.now() - interval '30 days';
  v_week  timestamptz := pg_catalog.now() - interval '7 days';
begin
  perform public.admin_assert();
  v_today := public.user_local_today(auth.uid());
  v_tz := coalesce((select p.time_zone from public.profiles as p where p.id = auth.uid()), 'Asia/Kolkata');

  return pg_catalog.jsonb_build_object(
    'totals', (
      select pg_catalog.jsonb_build_object(
        'last7', count(*) filter (where e.created_at >= v_week),
        'last30', count(*)
      )
      from public.client_errors as e
      where e.created_at >= v_since
    ),
    'platforms', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.platform), '[]'::jsonb)
      from (
        select e.platform,
               count(*) filter (where e.created_at >= v_week) as last7,
               count(*) as last30
          from public.client_errors as e
         where e.created_at >= v_since
         group by e.platform
      ) as p
    ),
    'groups', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(g) order by g.last30 desc, g.error_code, g.screen, g.platform, g.app_version), '[]'::jsonb)
      from (
        select e.error_code, e.screen, e.platform, e.app_version,
               count(*) filter (where e.created_at >= v_week) as last7,
               count(*) as last30
          from public.client_errors as e
         where e.created_at >= v_since
         group by e.error_code, e.screen, e.platform, e.app_version
         order by last30 desc
         limit 100
      ) as g
    ),
    'daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object(
                 'day', d.day,
                 'count', (
                   select count(*) from public.client_errors as e
                    where e.created_at >= v_since
                      and (e.created_at at time zone v_tz)::date = d.day
                 )
               ) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, 29) as g) as d
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke execute on function public.admin_assert() from public, anon, authenticated;

revoke execute on function public.admin_gate() from public, anon;
revoke execute on function public.admin_overview() from public, anon;
revoke execute on function public.admin_feedback_list(text, text, timestamptz, integer) from public, anon;
revoke execute on function public.admin_set_feedback_status(uuid, text) from public, anon;
revoke execute on function public.admin_roma_quality() from public, anon;
revoke execute on function public.admin_roma_shared(integer) from public, anon;
revoke execute on function public.admin_errors() from public, anon;

grant execute on function public.admin_gate() to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_feedback_list(text, text, timestamptz, integer) to authenticated;
grant execute on function public.admin_set_feedback_status(uuid, text) to authenticated;
grant execute on function public.admin_roma_quality() to authenticated;
grant execute on function public.admin_roma_shared(integer) to authenticated;
grant execute on function public.admin_errors() to authenticated;

-- ---------------------------------------------------------------------------
-- 90-day cleanup of usage and failure signals, daily
-- ---------------------------------------------------------------------------

comment on function public.prune_app_signals() is
  'Deletes app_activity_days and client_errors rows older than 90 days. Daily via pg_cron (app-signals-retention).';

-- A named job replaces one of the same name, so this is safe to run again.
select cron.schedule(
  'app-signals-retention',
  '45 20 * * *',
  $job$ select public.prune_app_signals(); $job$
);
