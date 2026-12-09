-- Sprint 15a-2 (owner brief 2026-12-10): the admin Command Centre as an analytics tool. Web
-- only. Same rules as 15a (20261210120000_admin.sql): every read is a SECURITY DEFINER function
-- that calls admin_assert() first (FC087 not an admin, FC088 sign in again), returns counts and
-- percentages only, and never anyone's accounts, balances, amounts, transactions or Roma
-- conversations. No new tracking: everything below reads data the app already keeps.
--
-- New in 15a-2:
--   * A date range on every page: p_days is 7, 30 or 90 (FC090 otherwise). The range is the
--     admin's own days (profile time zone), ending today, today included.
--   * Small groups: a count of PEOPLE from 1 to 4 is returned as null (the web shows "<5"),
--     and so is a percentage of people whose base is under 5 or whose part is 1 to 4 (the
--     exact number could be worked out from it). Zero stays zero. Counts of events (errors,
--     entries, Roma questions, ratings) are not people and stay exact.
--   * admin_users: sign-ups per day by method and platform, the activation funnel, weekly
--     cohort retention (D1/D7/D30), DAU/WAU/MAU and stickiness, people inactive 14+ days.
--   * admin_engagement: % of active people who used each feature in the range, and entries
--     added per day (counts by type, never amounts).
--   * admin_feedback_summary; admin_feedback_list takes the range.
--   * admin_roma_quality: 👍/👎 per day, reasons, answer time p50/p90, cost per answer, and
--     the month's AI spend against the cap counted as the cap is (Roma + UPI import
--     categorising, model_spend_since); 15a showed Roma only.
--
-- Definitions (the brief's metric → the data behind it):
--   active             a row in app_activity_days (the app opened or the web loaded) on a day
--   sign-up method     auth.users.raw_app_meta_data ->> 'provider' (email, google, apple)
--   sign-up platform   the platform of the person's first app_activity_days row (unknown when
--                      none is kept; rows are kept 90 days)
--   first account      an accounts row of kind bank, cash or other (loan and card accounts are
--                      made by their own forms)
--   first expense 24 h a new expense (not an edit: replaces_id is null) created within 24 hours
--                      of sign-up
--   active on day N    active on the person's own sign-up day + N (their time zone, the same
--                      days app_activity_days uses). A cohort's cell waits until every member
--                      has reached day N.
--   stickiness         average daily active people over the last 30 days ÷ people active in
--                      those 30 days
--   inactive 14+ days  accounts older than 14 days with no active day in the last 14
--   used a feature     made a new row of it in the range: expenses (transactions), UPI import
--                      (upi_imports), budgets, goals, loans and cards (loans, credit_cards,
--                      borrowings), investments (investments, fixed_deposits), SIPs
--                      (investment_sips), Roma (a question that reached the model), feedback
--   answer time        roma_usage settled rows: ended_at − created_at (reserve to settle: the
--                      whole question, model and tools; not the network to the phone)
-- Not measurable without new tracking (proposed to the owner, not added): finished the tour,
-- account deletions, app lock on, reminders on, Roma answers held back by the figure check and
-- refusals. Those fields are returned as null with "tracked": false.
--
-- The 15a versions of admin_overview(), admin_errors(), admin_roma_quality() and
-- admin_feedback_list(text, text, timestamptz, integer) are dropped: they returned exact small
-- counts. Until the web that calls the new ones is deployed, /admin shows "couldn't load".
--
-- New error code: FC090 unknown date range.

-- ---------------------------------------------------------------------------
-- Helpers (not callable by clients)
-- ---------------------------------------------------------------------------

-- A count of people: null for 1 to 4.
create function public.admin_k(p_count bigint)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select case when p_count between 1 and 4 then null else p_count end;
$$;

-- A percentage of people to one decimal: null when the base is under 5 or the part is 1 to 4.
create function public.admin_pct(p_part bigint, p_whole bigint)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_whole is null or p_whole < 5 or p_part between 1 and 4 then null
    else pg_catalog.round(100.0 * coalesce(p_part, 0) / p_whole, 1)
  end;
$$;

-- 7, 30 or 90; FC090 otherwise.
create function public.admin_range(p_days integer)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_days is null or p_days not in (7, 30, 90) then
    raise exception 'Unknown date range' using errcode = 'FC090';
  end if;
  return p_days;
end;
$$;

-- The admin's time zone (as user_local_today reads it).
create function public.admin_tz()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.time_zone from public.profiles as p where p.id = auth.uid()), 'UTC');
$$;

-- How an account signed up: email, google, apple or other.
create function public.admin_signup_method(p_app_meta jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case coalesce(p_app_meta ->> 'provider', 'email')
    when 'email' then 'email'
    when 'google' then 'google'
    when 'apple' then 'apple'
    else 'other'
  end;
$$;

revoke execute on function public.admin_k(bigint) from public, anon, authenticated;
revoke execute on function public.admin_pct(bigint, bigint) from public, anon, authenticated;
revoke execute on function public.admin_range(integer) from public, anon, authenticated;
revoke execute on function public.admin_tz() from public, anon, authenticated;
revoke execute on function public.admin_signup_method(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The 15a readers with exact counts
-- ---------------------------------------------------------------------------

drop function public.admin_overview();
drop function public.admin_errors();
drop function public.admin_roma_quality();
drop function public.admin_feedback_list(text, text, timestamptz, integer);

-- ---------------------------------------------------------------------------
-- Overview
-- ---------------------------------------------------------------------------

create function public.admin_overview(p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_from  date;
  v_since timestamptz;
  v_tz    text;
begin
  perform public.admin_assert();
  perform public.admin_range(p_days);
  v_today := public.user_local_today(auth.uid());
  v_tz := public.admin_tz();
  v_from := v_today - (p_days - 1);
  v_since := v_from::timestamp at time zone v_tz;

  return pg_catalog.jsonb_build_object(
    'today', v_today,
    'from', v_from,
    'people', (
      select pg_catalog.jsonb_build_object(
        'total', public.admin_k(count(*)),
        'new', public.admin_k(count(*) filter (where u.created_at >= v_since))
      )
      from auth.users as u
    ),
    'active', (
      select pg_catalog.jsonb_build_object(
        'dau', public.admin_k(count(distinct a.user_id) filter (where a.day = v_today)),
        'wau', public.admin_k(count(distinct a.user_id) filter (where a.day > v_today - 7)),
        'mau', public.admin_k(count(distinct a.user_id) filter (where a.day > v_today - 30)),
        'range', public.admin_k(count(distinct a.user_id) filter (where a.day >= v_from))
      )
      from public.app_activity_days as a
      where a.day >= least(v_from, v_today - 29) and a.day <= v_today
    ),
    'daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object(
                 'day', d.day,
                 'count', public.admin_k((select count(distinct a.user_id) from public.app_activity_days as a where a.day = d.day))
               ) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, p_days - 1) as g) as d
    ),
    'platforms', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('platform', p.platform, 'people', public.admin_k(p.people)) order by p.platform), '[]'::jsonb)
      from (
        select a.platform, count(distinct a.user_id) as people
          from public.app_activity_days as a
         where a.day >= v_from and a.day <= v_today
         group by a.platform
      ) as p
    ),
    'versions', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('platform', v.platform, 'app_version', v.app_version, 'people', public.admin_k(v.people))
                                           order by v.people desc, v.platform, v.app_version), '[]'::jsonb)
      from (
        select a.platform, a.app_version, count(distinct a.user_id) as people
          from public.app_activity_days as a
         where a.day >= v_from and a.day <= v_today
         group by a.platform, a.app_version
         order by people desc
         limit 50
      ) as v
    ),
    'events', pg_catalog.jsonb_build_object(
      'errors', (select count(*) from public.client_errors as e where e.created_at >= v_since),
      'roma_questions', (select count(*) from public.roma_usage as r where r.status <> 'released' and r.created_at >= v_since),
      'feedback', (select count(*) from public.feedback as f where f.created_at >= v_since),
      'feedback_new', (select count(*) from public.feedback as f where f.status = 'new')
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Users and retention
-- ---------------------------------------------------------------------------

create function public.admin_users(p_days integer)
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
  v_signups jsonb;
  v_funnel  jsonb;
  v_cohorts jsonb;
  v_active  jsonb;
begin
  perform public.admin_assert();
  perform public.admin_range(p_days);
  v_today := public.user_local_today(auth.uid());
  v_tz := public.admin_tz();
  v_from := v_today - (p_days - 1);
  v_since := v_from::timestamp at time zone v_tz;

  -- Sign-ups in the range: per admin day by method, and totals by method and first platform.
  with s as (
    select (u.created_at at time zone v_tz)::date as day,
           public.admin_signup_method(u.raw_app_meta_data) as method,
           coalesce((select a.platform from public.app_activity_days as a
                      where a.user_id = u.id order by a.day, a.platform limit 1), 'unknown') as platform
      from auth.users as u
     where u.created_at >= v_since
  )
  select pg_catalog.jsonb_build_object(
    'total', public.admin_k((select count(*) from s)),
    'daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object(
                 'day', d.day,
                 'total', public.admin_k((select count(*) from s where s.day = d.day)),
                 'email', public.admin_k((select count(*) from s where s.day = d.day and s.method = 'email')),
                 'google', public.admin_k((select count(*) from s where s.day = d.day and s.method = 'google')),
                 'apple', public.admin_k((select count(*) from s where s.day = d.day and s.method = 'apple')),
                 'other', public.admin_k((select count(*) from s where s.day = d.day and s.method = 'other'))
               ) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, p_days - 1) as g) as d
    ),
    'methods', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('method', m.method, 'people', public.admin_k(m.people)) order by m.method), '[]'::jsonb)
      from (select s.method, count(*) as people from s group by s.method) as m
    ),
    'platforms', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('platform', p.platform, 'people', public.admin_k(p.people)) order by p.platform), '[]'::jsonb)
      from (select s.platform, count(*) as people from s group by s.platform) as p
    )
  )
  into v_signups;

  -- The activation funnel for people who signed up in the range. Each step is a share of the
  -- sign-ups (not of the step before); day 7 counts only people who have reached it.
  with c as (
    select u.id, u.created_at,
           (u.created_at at time zone coalesce(p.time_zone, 'UTC'))::date as d0,
           (pg_catalog.now() at time zone coalesce(p.time_zone, 'UTC'))::date as their_today
      from auth.users as u
      left join public.profiles as p on p.id = u.id
     where u.created_at >= v_since
  ), f as (
    select c.d0 + 7 <= c.their_today as day7_ready,
           exists (select 1 from public.accounts as a
                    where a.user_id = c.id and a.kind in ('bank', 'cash', 'other')) as has_account,
           exists (select 1 from public.transactions as t
                    where t.user_id = c.id and t.type = 'expense' and t.replaces_id is null
                      and t.created_at < c.created_at + interval '24 hours') as expense_24h,
           exists (select 1 from public.app_activity_days as a
                    where a.user_id = c.id and a.day = c.d0 + 7) as active_day7
      from c
  )
  select pg_catalog.jsonb_build_object(
    'signed_up', public.admin_k(count(*)),
    'tour', pg_catalog.jsonb_build_object('tracked', false),
    'account', pg_catalog.jsonb_build_object(
      'people', public.admin_k(count(*) filter (where f.has_account)),
      'pct', public.admin_pct(count(*) filter (where f.has_account), count(*))),
    'expense_24h', pg_catalog.jsonb_build_object(
      'people', public.admin_k(count(*) filter (where f.expense_24h)),
      'pct', public.admin_pct(count(*) filter (where f.expense_24h), count(*))),
    'active_day7', pg_catalog.jsonb_build_object(
      'base', public.admin_k(count(*) filter (where f.day7_ready)),
      'people', public.admin_k(count(*) filter (where f.day7_ready and f.active_day7)),
      'pct', public.admin_pct(count(*) filter (where f.day7_ready and f.active_day7), count(*) filter (where f.day7_ready)))
  )
  from f
  into v_funnel;

  -- Weekly cohorts (Monday weeks of each person's own sign-up day) starting in the range.
  with c as (
    select u.id,
           (u.created_at at time zone coalesce(p.time_zone, 'UTC'))::date as d0,
           (pg_catalog.now() at time zone coalesce(p.time_zone, 'UTC'))::date as their_today
      from auth.users as u
      left join public.profiles as p on p.id = u.id
     where u.created_at >= (pg_catalog.date_trunc('week', v_from)::date)::timestamp at time zone v_tz - interval '1 day'
  ), m as (
    select pg_catalog.date_trunc('week', c.d0)::date as week,
           c.d0 + 1 <= c.their_today as r1,
           c.d0 + 7 <= c.their_today as r7,
           c.d0 + 30 <= c.their_today as r30,
           exists (select 1 from public.app_activity_days as a where a.user_id = c.id and a.day = c.d0 + 1) as a1,
           exists (select 1 from public.app_activity_days as a where a.user_id = c.id and a.day = c.d0 + 7) as a7,
           exists (select 1 from public.app_activity_days as a where a.user_id = c.id and a.day = c.d0 + 30) as a30
      from c
  ), w as (
    select m.week, count(*) as size,
           count(*) filter (where m.r1) as r1, count(*) filter (where m.a1) as a1,
           count(*) filter (where m.r7) as r7, count(*) filter (where m.a7) as a7,
           count(*) filter (where m.r30) as r30, count(*) filter (where m.a30) as a30
      from m
     where m.week >= pg_catalog.date_trunc('week', v_from)::date
     group by m.week
  )
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object(
             'week', w.week,
             'size', public.admin_k(w.size),
             'd1', pg_catalog.jsonb_build_object('ready', w.r1 = w.size, 'pct', case when w.r1 = w.size then public.admin_pct(w.a1, w.size) end),
             'd7', pg_catalog.jsonb_build_object('ready', w.r7 = w.size, 'pct', case when w.r7 = w.size then public.admin_pct(w.a7, w.size) end),
             'd30', pg_catalog.jsonb_build_object('ready', w.r30 = w.size, 'pct', case when w.r30 = w.size then public.admin_pct(w.a30, w.size) end)
           ) order by w.week desc), '[]'::jsonb)
  from w
  into v_cohorts;

  -- Active people now, stickiness and the daily series for the range.
  with a as (
    select x.user_id, x.day
      from public.app_activity_days as x
     where x.day >= least(v_from, v_today - 29) and x.day <= v_today
  ), mau as (
    select count(distinct a.user_id) as people,
           (select count(*) from (select distinct a2.user_id, a2.day from a as a2 where a2.day > v_today - 30) as ud) as person_days
      from a
     where a.day > v_today - 30
  )
  select pg_catalog.jsonb_build_object(
    'dau', public.admin_k((select count(distinct a.user_id) from a where a.day = v_today)),
    'wau', public.admin_k((select count(distinct a.user_id) from a where a.day > v_today - 7)),
    'mau', public.admin_k(mau.people),
    'stickiness', case
      when mau.people < 5 then null
      else pg_catalog.round(100.0 * (mau.person_days / 30.0) / mau.people, 1)
    end,
    'daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object(
                 'day', d.day,
                 'count', public.admin_k((select count(distinct a.user_id) from a where a.day = d.day))
               ) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, p_days - 1) as g) as d
    )
  )
  from mau
  into v_active;

  return pg_catalog.jsonb_build_object(
    'today', v_today,
    'from', v_from,
    'signups', v_signups,
    'funnel', v_funnel,
    'cohorts', v_cohorts,
    'active', v_active,
    'deletions', pg_catalog.jsonb_build_object('tracked', false),
    'inactive_14d', public.admin_k((
      select count(*)
        from auth.users as u
       where u.created_at < pg_catalog.now() - interval '14 days'
         and not exists (select 1 from public.app_activity_days as a
                          where a.user_id = u.id and a.day > v_today - 14)
    ))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Engagement and features
-- ---------------------------------------------------------------------------

create function public.admin_engagement(p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today  date;
  v_from   date;
  v_since  timestamptz;
  v_tz     text;
  v_active bigint;
  v_rows   jsonb;
begin
  perform public.admin_assert();
  perform public.admin_range(p_days);
  v_today := public.user_local_today(auth.uid());
  v_tz := public.admin_tz();
  v_from := v_today - (p_days - 1);
  v_since := v_from::timestamp at time zone v_tz;

  select count(distinct a.user_id) into v_active
    from public.app_activity_days as a
   where a.day >= v_from and a.day <= v_today;

  -- People active in the range who made a new row of each feature in the range.
  with active as (
    select distinct a.user_id from public.app_activity_days as a where a.day >= v_from and a.day <= v_today
  ), used as (
    select 1 as ord, 'expenses' as feature, t.user_id from public.transactions as t
     where t.type = 'expense' and t.replaces_id is null and t.created_at >= v_since
    union
    select 2, 'upi_import', x.user_id from public.upi_imports as x where x.created_at >= v_since
    union
    select 3, 'budgets', x.user_id from public.budgets as x where x.created_at >= v_since
    union
    select 4, 'goals', x.user_id from public.goals as x where x.created_at >= v_since
    union
    select 5, 'loans', x.user_id from public.loans as x where x.created_at >= v_since
    union
    select 5, 'loans', x.user_id from public.credit_cards as x where x.created_at >= v_since
    union
    select 5, 'loans', x.user_id from public.borrowings as x where x.created_at >= v_since
    union
    select 6, 'investments', x.user_id from public.investments as x where x.created_at >= v_since
    union
    select 6, 'investments', x.user_id from public.fixed_deposits as x where x.created_at >= v_since
    union
    select 7, 'sip', x.user_id from public.investment_sips as x where x.created_at >= v_since
    union
    select 8, 'roma', x.user_id from public.roma_usage as x
     where x.status <> 'released' and x.user_id is not null and x.created_at >= v_since
    union
    select 9, 'feedback', x.user_id from public.feedback as x where x.created_at >= v_since
  ), counted as (
    select u.ord, u.feature, count(distinct u.user_id) as people
      from used as u
      join active using (user_id)
     group by u.ord, u.feature
  ), features as (
    select f.ord, f.feature
      from (values (1, 'expenses'), (2, 'upi_import'), (3, 'budgets'), (4, 'goals'), (5, 'loans'),
                   (6, 'investments'), (7, 'sip'), (8, 'roma'), (9, 'feedback')) as f (ord, feature)
  )
  select pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object(
             'feature', f.feature,
             'tracked', true,
             'people', public.admin_k(coalesce(c.people, 0)),
             'pct', public.admin_pct(coalesce(c.people, 0), v_active)
           ) order by f.ord)
         || '[{"feature": "app_lock", "tracked": false}, {"feature": "reminders", "tracked": false}]'::jsonb
    into v_rows
    from features as f
    left join counted as c on c.feature = f.feature;

  return pg_catalog.jsonb_build_object(
    'today', v_today,
    'from', v_from,
    'active', public.admin_k(v_active),
    'features', v_rows,
    -- New entries (not edits) added per admin day, by type. Counts only.
    'entries', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object(
                 'day', d.day,
                 'expense', coalesce(e.expense, 0),
                 'income', coalesce(e.income, 0),
                 'transfer', coalesce(e.transfer, 0)
               ) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, p_days - 1) as g) as d
      left join (
        select (t.created_at at time zone v_tz)::date as day,
               count(*) filter (where t.type = 'expense') as expense,
               count(*) filter (where t.type = 'income') as income,
               count(*) filter (where t.type = 'transfer') as transfer
          from public.transactions as t
         where t.created_at >= v_since and t.replaces_id is null
         group by 1
      ) as e on e.day = d.day
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Feedback
-- ---------------------------------------------------------------------------

create function public.admin_feedback_summary(p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_from  date;
  v_since timestamptz;
  v_tz    text;
begin
  perform public.admin_assert();
  perform public.admin_range(p_days);
  v_today := public.user_local_today(auth.uid());
  v_tz := public.admin_tz();
  v_from := v_today - (p_days - 1);
  v_since := v_from::timestamp at time zone v_tz;

  return pg_catalog.jsonb_build_object(
    'today', v_today,
    'from', v_from,
    'messages', (select count(*) from public.feedback as f where f.created_at >= v_since),
    'senders', public.admin_k((select count(distinct f.user_id) from public.feedback as f where f.created_at >= v_since)),
    -- The average rating says something about each sender only when there are 5 or more.
    'avg_rating', (
      select case when count(distinct f.user_id) < 5 then null else pg_catalog.round(avg(f.rating), 1) end
        from public.feedback as f
       where f.created_at >= v_since and f.rating is not null
    ),
    'kinds', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind', k.kind, 'count', k.n) order by k.n desc, k.kind), '[]'::jsonb)
      from (select f.kind, count(*) as n from public.feedback as f where f.created_at >= v_since group by f.kind) as k
    ),
    'statuses', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('status', s.status, 'count', s.n) order by s.status), '[]'::jsonb)
      from (select f.status, count(*) as n from public.feedback as f where f.created_at >= v_since group by f.status) as s
    ),
    'daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object(
                 'day', d.day,
                 'count', (select count(*) from public.feedback as f
                            where f.created_at >= v_since and (f.created_at at time zone v_tz)::date = d.day)
               ) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, p_days - 1) as g) as d
    )
  );
end;
$$;

-- The 15a inbox, limited to the range. Newest first; p_before pages back.
create function public.admin_feedback_list(
  p_days integer,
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
declare
  v_since timestamptz;
begin
  perform public.admin_assert();
  perform public.admin_range(p_days);
  v_since := (public.user_local_today(auth.uid()) - (p_days - 1))::timestamp at time zone public.admin_tz();
  return query
    select f.id, f.kind, f.rating, f.message, f.platform, f.app_version, f.status, f.created_at, u.email::text
      from public.feedback as f
      left join auth.users as u on u.id = f.user_id
     where f.created_at >= v_since
       and (p_kind is null or f.kind = p_kind)
       and (p_status is null or f.status = p_status)
       and (p_before is null or f.created_at < p_before)
     order by f.created_at desc, f.id
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

-- ---------------------------------------------------------------------------
-- Roma quality (live)
-- ---------------------------------------------------------------------------

create function public.admin_roma_quality(p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today       date;
  v_from        date;
  v_since       timestamptz;
  v_tz          text;
  v_month_start timestamptz := pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'UTC') at time zone 'UTC';
begin
  perform public.admin_assert();
  perform public.admin_range(p_days);
  v_today := public.user_local_today(auth.uid());
  v_tz := public.admin_tz();
  v_from := v_today - (p_days - 1);
  v_since := v_from::timestamp at time zone v_tz;

  return pg_catalog.jsonb_build_object(
    'today', v_today,
    'from', v_from,
    -- Ratings by when they were last set.
    'ratings', (
      select pg_catalog.jsonb_build_object(
        'up', count(*) filter (where r.rating = 'up'),
        'down', count(*) filter (where r.rating = 'down'),
        'raters', public.admin_k(count(distinct r.user_id))
      )
      from public.roma_feedback as r
      where r.updated_at >= v_since
    ),
    'ratings_daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object('day', d.day, 'up', coalesce(x.up, 0), 'down', coalesce(x.down, 0)) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, p_days - 1) as g) as d
      left join (
        select (r.updated_at at time zone v_tz)::date as day,
               count(*) filter (where r.rating = 'up') as up,
               count(*) filter (where r.rating = 'down') as down
          from public.roma_feedback as r
         where r.updated_at >= v_since
         group by 1
      ) as x on x.day = d.day
    ),
    'reasons', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.count desc, x.reason), '[]'::jsonb)
      from (
        select coalesce(r.reason, 'none') as reason, count(*) as count
          from public.roma_feedback as r
         where r.rating = 'down' and r.updated_at >= v_since
         group by 1
      ) as x
    ),
    'questions', (
      select pg_catalog.jsonb_build_object(
        'asked', count(*) filter (where u.status <> 'released'),
        'answered_or_failed_after_call', count(*) filter (where u.status = 'settled'),
        'stopped_before_call', count(*) filter (where u.status = 'released'),
        'people', public.admin_k(count(distinct u.user_id) filter (where u.status <> 'released'))
      )
      from public.roma_usage as u
      where u.created_at >= v_since
    ),
    'daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object('day', d.day, 'count', coalesce(x.n, 0)) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, p_days - 1) as g) as d
      left join (
        select (u.created_at at time zone v_tz)::date as day, count(*) as n
          from public.roma_usage as u
         where u.status <> 'released' and u.created_at >= v_since
         group by 1
      ) as x on x.day = d.day
    ),
    'latency', (
      select pg_catalog.jsonb_build_object(
        'answers', count(*),
        'p50_ms', pg_catalog.round((percentile_cont(0.5) within group (order by extract(epoch from (u.ended_at - u.created_at))::double precision) * 1000)::numeric),
        'p90_ms', pg_catalog.round((percentile_cont(0.9) within group (order by extract(epoch from (u.ended_at - u.created_at))::double precision) * 1000)::numeric)
      )
      from public.roma_usage as u
      where u.status = 'settled' and u.created_at >= v_since
    ),
    'cost', (
      select pg_catalog.jsonb_build_object(
        'answers', count(*),
        'total_usd', coalesce(sum(u.cost_usd), 0),
        'avg_usd', pg_catalog.round(avg(u.cost_usd), 6),
        'p50_usd', pg_catalog.round((percentile_cont(0.5) within group (order by u.cost_usd::double precision))::numeric, 6)
      )
      from public.roma_usage as u
      where u.status = 'settled' and u.created_at >= v_since
    ),
    -- This UTC month, as the provider bills and as the cap counts it (both ledgers).
    'spend', pg_catalog.jsonb_build_object(
      'month_usd', public.model_spend_since(v_month_start, null),
      'roma_usd', (select coalesce(sum(public.roma_counted_usd(u)), 0) from public.roma_usage as u where u.created_at >= v_month_start),
      'cap_usd', (select s.monthly_budget_usd from public.roma_settings as s limit 1)
    ),
    'held_back', pg_catalog.jsonb_build_object('tracked', false),
    'refusals', pg_catalog.jsonb_build_object('tracked', false)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Errors
-- ---------------------------------------------------------------------------

create function public.admin_errors(p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_from  date;
  v_since timestamptz;
  v_tz    text;
begin
  perform public.admin_assert();
  perform public.admin_range(p_days);
  v_today := public.user_local_today(auth.uid());
  v_tz := public.admin_tz();
  v_from := v_today - (p_days - 1);
  v_since := v_from::timestamp at time zone v_tz;

  return pg_catalog.jsonb_build_object(
    'today', v_today,
    'from', v_from,
    'total', (select count(*) from public.client_errors as e where e.created_at >= v_since),
    'people', public.admin_k((select count(distinct e.user_id) from public.client_errors as e where e.created_at >= v_since)),
    'platforms', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('platform', p.platform, 'count', p.n) order by p.platform), '[]'::jsonb)
      from (select e.platform, count(*) as n from public.client_errors as e where e.created_at >= v_since group by e.platform) as p
    ),
    'groups', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(g) order by g.count desc, g.error_code, g.screen, g.platform, g.app_version), '[]'::jsonb)
      from (
        select e.error_code, e.screen, e.platform, e.app_version, count(*) as count
          from public.client_errors as e
         where e.created_at >= v_since
         group by e.error_code, e.screen, e.platform, e.app_version
         order by count desc
         limit 100
      ) as g
    ),
    'daily', (
      select pg_catalog.jsonb_agg(
               pg_catalog.jsonb_build_object('day', d.day, 'count', coalesce(x.n, 0)) order by d.day)
      from (select (v_today - g)::date as day from pg_catalog.generate_series(0, p_days - 1) as g) as d
      left join (
        select (e.created_at at time zone v_tz)::date as day, count(*) as n
          from public.client_errors as e
         where e.created_at >= v_since
         group by 1
      ) as x on x.day = d.day
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------

revoke execute on function public.admin_overview(integer) from public, anon;
revoke execute on function public.admin_users(integer) from public, anon;
revoke execute on function public.admin_engagement(integer) from public, anon;
revoke execute on function public.admin_feedback_summary(integer) from public, anon;
revoke execute on function public.admin_feedback_list(integer, text, text, timestamptz, integer) from public, anon;
revoke execute on function public.admin_roma_quality(integer) from public, anon;
revoke execute on function public.admin_errors(integer) from public, anon;

grant execute on function public.admin_overview(integer) to authenticated;
grant execute on function public.admin_users(integer) to authenticated;
grant execute on function public.admin_engagement(integer) to authenticated;
grant execute on function public.admin_feedback_summary(integer) to authenticated;
grant execute on function public.admin_feedback_list(integer, text, text, timestamptz, integer) to authenticated;
grant execute on function public.admin_roma_quality(integer) to authenticated;
grant execute on function public.admin_errors(integer) to authenticated;
