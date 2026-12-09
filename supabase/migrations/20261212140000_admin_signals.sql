-- Sprint 15a-2c (owner approval 2026-12-10): five privacy-safe signals for the admin Command
-- Centre, as proposed in docs/admin-metrics.md. Nothing else about the person is collected.
--
-- 1. profiles.welcome_finished_at: the database time the person first reached the last card of
--    the welcome (web) or "How FinCreador works" (phone). Set once by note_welcome_finished();
--    clients can't write the column.
-- 2. account_deletions_daily (day, count): delete_my_account() adds one to today's (UTC) count
--    in the same transaction as the deletion. No user id, email or anything else.
--    delete_my_account is replaced with the body of 20261210130000_session_sign_in.sql plus that
--    line; the checks, codes (FC079, FC080) and the 15-minute window are unchanged.
-- 3 + 4. app_activity_days.app_lock_on and reminders_on: true / false, sent by the phone with
--    the app-open signal it already sends (note_app_open gains two optional arguments). Null
--    from the web and from phone builds before this change. No lock wait, reminder times or
--    reminder types. Kept 90 days with the rest of the row.
-- 5. roma_usage.outcome: answered, held_back (the figure check or Roma's rules kept the answer
--    back), refused (the model refused) or error, written by the server in the same call that
--    settles the question (roma_settle_request gains an optional p_outcome), so it is set once,
--    with the request's own id, and never by a separate client call. A code only: never the
--    question, answer or figures.
--
-- admin_signals(p_days) reads all five for /admin (same rules as 20261212120000: admin_assert,
-- people counts 1–4 null, percentages of small groups null). It supersedes the "tracked": false
-- placeholders the older readers still return.
--
-- New error codes: none (note_welcome_finished ignores calls it doesn't apply to; an unknown
-- outcome is refused by roma_settle_request with 22023, as its other bad inputs are).

-- ---------------------------------------------------------------------------
-- 1. Welcome finished
-- ---------------------------------------------------------------------------

alter table public.profiles add column welcome_finished_at timestamptz;

comment on column public.profiles.welcome_finished_at is
  'When the person first reached the last welcome card (database time). Set once by note_welcome_finished(). Admin funnel only.';

create function public.note_welcome_finished()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles
     set welcome_finished_at = pg_catalog.now()
   where id = auth.uid() and welcome_finished_at is null;
$$;

revoke execute on function public.note_welcome_finished() from public, anon;
grant execute on function public.note_welcome_finished() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Account deletions per day
-- ---------------------------------------------------------------------------

create table public.account_deletions_daily (
  day   date primary key,
  count integer not null default 0,

  constraint account_deletions_daily_count check (count >= 0)
);

comment on table public.account_deletions_daily is
  'Accounts deleted per UTC day, counted by delete_my_account. No user id. No client access; read by admin_signals.';

revoke all on table public.account_deletions_daily from anon, authenticated;
alter table public.account_deletions_daily enable row level security;

create or replace function public.delete_my_account(p_confirm text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_confirm is distinct from 'DELETE' then
    raise exception 'Type DELETE to confirm' using errcode = 'FC079';
  end if;
  if coalesce(public.session_signed_in_at(), '-infinity') < pg_catalog.now() - interval '15 minutes' then
    raise exception 'Please sign in again to delete your account' using errcode = 'FC080';
  end if;
  insert into public.account_deletions_daily as d (day, count)
  values ((pg_catalog.now() at time zone 'UTC')::date, 1)
  on conflict (day) do update set count = d.count + 1;
  delete from auth.users where id = v_user;
end;
$$;

comment on function public.delete_my_account(text) is
  'Deletes the caller''s account and all their data (cascade from auth.users) and adds one to today''s account_deletions_daily count. Needs p_confirm = ''DELETE'' and this session signed in within the last 15 minutes (JWT amr).';

-- ---------------------------------------------------------------------------
-- 3 + 4. App lock and reminders on the app-open row
-- ---------------------------------------------------------------------------

alter table public.app_activity_days
  add column app_lock_on boolean,
  add column reminders_on boolean;

comment on column public.app_activity_days.app_lock_on is
  'Phone only: app lock was on when the app opened that day (latest that day). Null: not reported (web, older builds).';
comment on column public.app_activity_days.reminders_on is
  'Phone only: at least one reminder was on and notifications were allowed when the app opened that day. Null: not reported.';

-- Replaces the 20261204180000 version (same rules); two optional true/false settings, kept on
-- today's row. A setting not sent (null) leaves what today's row has.
drop function public.note_app_open(text, text);

create function public.note_app_open(
  p_platform text,
  p_app_version text,
  p_app_lock_on boolean default null,
  p_reminders_on boolean default null
)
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
  insert into public.app_activity_days as a (user_id, platform, day, app_version, app_lock_on, reminders_on)
  values (v_user, p_platform, v_today, p_app_version, p_app_lock_on, p_reminders_on)
  on conflict (user_id, platform, day) do update
    set app_version = excluded.app_version,
        app_lock_on = coalesce(excluded.app_lock_on, a.app_lock_on),
        reminders_on = coalesce(excluded.reminders_on, a.reminders_on)
    where a.app_version is distinct from excluded.app_version
       or (excluded.app_lock_on is not null and a.app_lock_on is distinct from excluded.app_lock_on)
       or (excluded.reminders_on is not null and a.reminders_on is distinct from excluded.reminders_on);
end;
$$;

revoke execute on function public.note_app_open(text, text, boolean, boolean) from public, anon;
grant execute on function public.note_app_open(text, text, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Roma outcome
-- ---------------------------------------------------------------------------

alter table public.roma_usage
  add column outcome text,
  add constraint roma_usage_outcome check (outcome is null or (outcome in ('answered', 'held_back', 'refused', 'error') and status = 'settled'));

comment on column public.roma_usage.outcome is
  'How a question that reached the model ended: answered, held_back, refused or error. Set by roma_settle_request with the settle; null before 15a-2c.';

-- Replaces the 20261105180000 version: the same checks and update, plus the outcome. The old
-- four-argument function is dropped (a second overload with a default would make four-argument
-- calls ambiguous); four-argument calls still work and leave the outcome null.
drop function public.roma_settle_request(uuid, integer, integer, numeric);

create function public.roma_settle_request(
  p_request_id uuid,
  p_input_tokens integer,
  p_output_tokens integer,
  p_cost_usd numeric,
  p_outcome text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_input_tokens is null or p_input_tokens < 0
     or p_output_tokens is null or p_output_tokens < 0
     or p_cost_usd is null or p_cost_usd < 0 or p_cost_usd > 1
     or (p_outcome is not null and p_outcome not in ('answered', 'held_back', 'refused', 'error')) then
    raise exception 'Invalid Roma usage' using errcode = '22023';
  end if;

  update public.roma_usage as u
     set status = 'settled',
         input_tokens = p_input_tokens,
         output_tokens = p_output_tokens,
         cost_usd = p_cost_usd,
         ended_at = pg_catalog.now(),
         outcome = p_outcome
   where u.id = p_request_id
     and u.user_id = (select auth.uid())
     and u.status = 'reserved';
  return found;
end;
$$;

comment on function public.roma_settle_request(uuid, integer, integer, numeric, text) is
  'Ends the caller''s own reservation once a provider call was made: real tokens and cost, and (15a-2c) how the question ended. Only a reserved row, once.';

revoke execute on function public.roma_settle_request(uuid, integer, integer, numeric, text) from public, anon;
grant execute on function public.roma_settle_request(uuid, integer, integer, numeric, text) to authenticated;

-- ---------------------------------------------------------------------------
-- The admin reader
-- ---------------------------------------------------------------------------

create function public.admin_signals(p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today   date;
  v_from    date;
  v_since   timestamptz;
  v_tz      text;
  v_signups bigint;
  v_tour    bigint;
  v_lock    jsonb;
begin
  perform public.admin_assert();
  perform public.admin_range(p_days);
  v_today := public.user_local_today(auth.uid());
  v_tz := public.admin_tz();
  v_from := v_today - (p_days - 1);
  v_since := v_from::timestamp at time zone v_tz;

  -- Sign-ups in the range who reached the last welcome card (the funnel's tour step).
  select count(*), count(*) filter (where p.welcome_finished_at is not null)
    into v_signups, v_tour
    from auth.users as u
    left join public.profiles as p on p.id = u.id
   where u.created_at >= v_since;

  -- Each phone person's latest reported settings in the range.
  with latest as (
    select distinct on (a.user_id) a.user_id, a.app_lock_on, a.reminders_on
      from public.app_activity_days as a
     where a.day >= v_from and a.day <= v_today and a.platform in ('android', 'ios')
       and (a.app_lock_on is not null or a.reminders_on is not null)
     order by a.user_id, a.day desc
  )
  select pg_catalog.jsonb_build_object(
    'reporting', public.admin_k(count(*)),
    'app_lock', pg_catalog.jsonb_build_object(
      'people', public.admin_k(count(*) filter (where l.app_lock_on)),
      'pct', public.admin_pct(count(*) filter (where l.app_lock_on), count(*) filter (where l.app_lock_on is not null))),
    'reminders', pg_catalog.jsonb_build_object(
      'people', public.admin_k(count(*) filter (where l.reminders_on)),
      'pct', public.admin_pct(count(*) filter (where l.reminders_on), count(*) filter (where l.reminders_on is not null)))
  )
  into v_lock
  from latest as l;

  return pg_catalog.jsonb_build_object(
    'today', v_today,
    'from', v_from,
    'tour', pg_catalog.jsonb_build_object('people', public.admin_k(v_tour), 'pct', public.admin_pct(v_tour, v_signups)),
    'settings', v_lock,
    -- Monday weeks (UTC days) overlapping the range; each count is people, so 1–4 is null.
    'deletions', (
      select coalesce(pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object('week', w.week, 'count', public.admin_k(coalesce(x.n, 0))) order by w.week), '[]'::jsonb)
      from (
        select pg_catalog.generate_series(pg_catalog.date_trunc('week', v_from::timestamp), v_today::timestamp, interval '1 week')::date as week
      ) as w
      left join (
        select pg_catalog.date_trunc('week', d.day::timestamp)::date as week, sum(d.count) as n
          from public.account_deletions_daily as d
         where d.day >= pg_catalog.date_trunc('week', v_from::timestamp)::date
         group by 1
      ) as x on x.week = w.week
    ),
    -- Questions that reached the model in the range, by how they ended (events: exact).
    'roma', (
      select pg_catalog.jsonb_build_object(
        'answered', count(*) filter (where r.outcome = 'answered'),
        'held_back', count(*) filter (where r.outcome = 'held_back'),
        'refused', count(*) filter (where r.outcome = 'refused'),
        'error', count(*) filter (where r.outcome = 'error'),
        'not_recorded', count(*) filter (where r.outcome is null)
      )
      from public.roma_usage as r
      where r.status = 'settled' and r.created_at >= v_since
    )
  );
end;
$$;

revoke execute on function public.admin_signals(integer) from public, anon;
grant execute on function public.admin_signals(integer) to authenticated;
