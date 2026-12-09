-- Sprint 15a-2b (owner brief 2026-12-10): Roma eval runs, stored for /admin/roma.
--
-- The eval set (apps/web/lib/ai/evals) runs in GitHub Actions against demo records (no
-- person's data). Each run is one row: when, git sha, model, how it was started, per-category
-- and overall pass rate, p50/p90 answer time, cost, and the failed case ids with a short reason.
-- Never a question's answer text.
--
-- The write path is narrow (owner: no service-role key in GitHub Actions): roma_eval_record(),
-- a SECURITY DEFINER function callable with the public (publishable) key, that accepts one run
-- only when it comes with the eval secret, and can only insert into roma_eval_runs. The secret
-- is stored as its SHA-256 only, in roma_eval_writers, which nobody can read or change from a
-- client. The owner adds it in the SQL editor, the hash made on their own machine:
--   printf %s "$ROMA_EVAL_SECRET" | shasum -a 256
--   insert into public.roma_eval_writers (secret_sha256) values ('<the 64 hex characters>');
-- At most 30 runs are stored a day (FC092 after that).
--
-- New error codes:
--   FC091 not allowed (no secret, or not the eval secret)
--   FC092 the run is not a valid eval run, or 30 runs were stored in the last 24 hours

create table public.roma_eval_runs (
  id            uuid primary key default gen_random_uuid(),
  ran_at        timestamptz not null,
  created_at    timestamptz not null default now(),
  git_sha       text not null,
  model         text not null,
  trigger       text not null,
  cases         integer not null,
  passed        integer not null,
  overall_score numeric(4, 1) not null,
  -- {"calculations": {"cases": 7, "passed": 6}, ...}
  categories    jsonb not null,
  p50_ms        integer not null,
  p90_ms        integer not null,
  cost_usd      numeric(10, 6) not null,
  -- [{"id": "calc-rent-year", "category": "calculations", "reason": "missing ₹3,00,000"}, ...]
  failures      jsonb not null default '[]'::jsonb,

  constraint roma_eval_runs_sha check (git_sha ~ '^[0-9a-f]{7,40}$'),
  constraint roma_eval_runs_model check (model ~ '^[a-z0-9._-]{1,64}$'),
  constraint roma_eval_runs_trigger check (trigger in ('schedule', 'push', 'pull_request', 'manual')),
  constraint roma_eval_runs_cases check (cases between 1 and 200 and passed between 0 and cases),
  constraint roma_eval_runs_score check (overall_score between 0 and 100),
  constraint roma_eval_runs_categories check (
    pg_catalog.jsonb_typeof(categories) = 'object' and pg_catalog.octet_length(categories::text) <= 4096
  ),
  constraint roma_eval_runs_latency check (p50_ms between 0 and 600000 and p90_ms between p50_ms and 600000),
  constraint roma_eval_runs_cost check (cost_usd between 0 and 5),
  constraint roma_eval_runs_failures check (
    pg_catalog.jsonb_typeof(failures) = 'array'
    and pg_catalog.jsonb_array_length(failures) <= 200
    and pg_catalog.octet_length(failures::text) <= 32768
  ),
  constraint roma_eval_runs_ran_at check (ran_at <= created_at + interval '5 minutes')
);

create index roma_eval_runs_ran_at_idx on public.roma_eval_runs (ran_at desc);

comment on table public.roma_eval_runs is
  'Roma eval runs from CI (scores, latency, cost, failed case ids). Written only by roma_eval_record; read only by admin_roma_evals.';

create table public.roma_eval_writers (
  secret_sha256 text primary key,
  created_at    timestamptz not null default now(),

  constraint roma_eval_writers_hash check (secret_sha256 ~ '^[0-9a-f]{64}$')
);

comment on table public.roma_eval_writers is
  'SHA-256 of the secret CI sends with an eval run. Added by the owner in the SQL editor. No client access.';

revoke all on table public.roma_eval_runs, public.roma_eval_writers from anon, authenticated;
alter table public.roma_eval_runs enable row level security;
alter table public.roma_eval_writers enable row level security;

-- ---------------------------------------------------------------------------
-- The write path
-- ---------------------------------------------------------------------------

create function public.roma_eval_record(p_secret text, p_run jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_secret is null
     or pg_catalog.length(p_secret) not between 32 and 200
     or not exists (
       select 1 from public.roma_eval_writers as w
        where w.secret_sha256 = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8')), 'hex')
     ) then
    raise exception 'Not allowed' using errcode = 'FC091';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('public.roma_eval_runs', 0));
  if (select count(*) from public.roma_eval_runs as r where r.created_at > pg_catalog.now() - interval '24 hours') >= 30 then
    raise exception 'Too many eval runs today' using errcode = 'FC092';
  end if;

  if p_run is null or pg_catalog.jsonb_typeof(p_run) <> 'object'
     or p_run - array['ran_at', 'git_sha', 'model', 'trigger', 'cases', 'passed', 'overall_score', 'categories',
                      'p50_ms', 'p90_ms', 'cost_usd', 'failures'] <> '{}'::jsonb then
    raise exception 'Not an eval run' using errcode = 'FC092';
  end if;

  begin
    insert into public.roma_eval_runs (ran_at, git_sha, model, trigger, cases, passed, overall_score, categories, p50_ms, p90_ms, cost_usd, failures)
    values (
      (p_run ->> 'ran_at')::timestamptz,
      p_run ->> 'git_sha',
      p_run ->> 'model',
      p_run ->> 'trigger',
      (p_run ->> 'cases')::integer,
      (p_run ->> 'passed')::integer,
      (p_run ->> 'overall_score')::numeric,
      p_run -> 'categories',
      (p_run ->> 'p50_ms')::integer,
      (p_run ->> 'p90_ms')::integer,
      (p_run ->> 'cost_usd')::numeric,
      coalesce(p_run -> 'failures', '[]'::jsonb)
    )
    returning id into v_id;
  exception
    when others then
      raise exception 'Not a valid eval run' using errcode = 'FC092';
  end;
  return v_id;
end;
$$;

comment on function public.roma_eval_record(text, jsonb) is
  'CI only: stores one Roma eval run when p_secret hashes to a row in roma_eval_writers (FC091 otherwise). Inserts into roma_eval_runs and nothing else; 30 a day (FC092).';

revoke execute on function public.roma_eval_record(text, jsonb) from public, authenticated;
grant execute on function public.roma_eval_record(text, jsonb) to anon;

-- ---------------------------------------------------------------------------
-- The admin reader
-- ---------------------------------------------------------------------------

-- Runs in the range, oldest first (the trend), and the latest run with its failed cases.
create function public.admin_roma_evals(p_days integer)
returns jsonb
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

  return pg_catalog.jsonb_build_object(
    'runs', (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.ran_at), '[]'::jsonb)
      from (
        select r.ran_at, r.git_sha, r.model, r.trigger, r.cases, r.passed, r.overall_score, r.categories, r.p50_ms, r.p90_ms, r.cost_usd
          from public.roma_eval_runs as r
         where r.ran_at >= v_since
         order by r.ran_at desc
         limit 200
      ) as x
    ),
    'latest', (
      select pg_catalog.to_jsonb(r) - 'id' - 'created_at'
        from public.roma_eval_runs as r
       order by r.ran_at desc
       limit 1
    )
  );
end;
$$;

revoke execute on function public.admin_roma_evals(integer) from public, anon;
grant execute on function public.admin_roma_evals(integer) to authenticated;
