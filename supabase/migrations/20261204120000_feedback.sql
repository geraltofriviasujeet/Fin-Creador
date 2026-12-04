-- In-app feedback and Roma answer ratings (owner brief 2026-12-04, 14.0d). Collected now, during
-- closed testing, for the Sprint 15 admin dashboard. Nothing here is financial data.
--
-- feedback: what a person sends from Settings → Send feedback (web and phone).
--   * kind bug / idea / praise / other; an optional 1–5 rating; a message of 1 to 1,000
--     characters (trimmed); platform web / android / ios and the app version, sent by the client.
--   * status new / seen / done, default new. Only the builder changes it (Sprint 15, server side).
--   * At most 10 messages per person per local day (the profile's time zone): FC075. A
--     per-person advisory lock makes the count safe against parallel sends.
--   * Users insert and read only their own rows; no update, no delete.
--
-- roma_feedback: 👍 / 👎 on one Roma answer (ai_messages row).
--   * One rating per person per answer (unique). Changing it updates that row, through
--     rate_roma_answer() (SECURITY INVOKER: RLS, column grants and the trigger apply).
--   * reason (wrong_numbers / not_helpful / too_long / other) and comment (up to 300 characters)
--     only with 👎; a 👍 clears them.
--   * shared_snapshot holds the question and answer text, copied here by the trigger from the
--     person's own ai_messages row, and only while `shared` is true ("Share this answer with the
--     builder", off by default). The client never sends the text, so nothing else can be put in.
--   * When the conversation is deleted (by the person, or after 180 days), message_id becomes
--     null and the snapshot is cleared with it; the bare rating stays for the totals.
--   * Users insert, read and change only their own rows; no delete.
--
-- New error codes (mapped in packages/api/src/feedback):
--   FC075 10 feedback messages today already      FC076 feedback message empty or over 1,000
--   FC077 that Roma answer isn't yours or is gone  FC078 Roma comment over 300 characters

-- ---------------------------------------------------------------------------
-- feedback
-- ---------------------------------------------------------------------------

create table public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  platform    text not null,
  app_version text not null,
  kind        text not null,
  rating      smallint,
  message     text not null,
  status      text not null default 'new',
  created_at  timestamptz not null default now(),

  constraint feedback_platform check (platform in ('web', 'android', 'ios')),
  constraint feedback_app_version check (app_version ~ '^[0-9A-Za-z.+-]{1,32}$'),
  constraint feedback_kind check (kind in ('bug', 'idea', 'praise', 'other')),
  constraint feedback_rating check (rating between 1 and 5),
  constraint feedback_message check (char_length(message) between 1 and 1000),
  constraint feedback_status check (status in ('new', 'seen', 'done'))
);

create index feedback_user_created_idx on public.feedback (user_id, created_at desc);
create index feedback_status_created_idx on public.feedback (status, created_at desc);

comment on table public.feedback is
  'Feedback sent from Settings (owner-only for users: insert and read). status is changed only by the builder.';

create function public.feedback_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tz    text;
  v_since timestamptz;
begin
  new.message := pg_catalog.btrim(coalesce(new.message, ''));
  if pg_catalog.char_length(new.message) not between 1 and 1000 then
    raise exception 'Feedback message must be 1 to 1000 characters' using errcode = 'FC076';
  end if;
  new.status := 'new';
  new.created_at := pg_catalog.now();

  -- One send at a time per person, so ten parallel sends can't all pass the count.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('feedback:' || new.user_id::text, 0));
  v_tz := coalesce((select p.time_zone from public.profiles as p where p.id = new.user_id), 'Asia/Kolkata');
  v_since := (public.user_local_today(new.user_id)::timestamp) at time zone v_tz;
  if (select count(*) from public.feedback as f where f.user_id = new.user_id and f.created_at >= v_since) >= 10 then
    raise exception 'At most 10 feedback messages a day' using errcode = 'FC075';
  end if;
  return new;
end;
$$;

create trigger feedback_validate
  before insert on public.feedback
  for each row execute function public.feedback_validate();

-- ---------------------------------------------------------------------------
-- roma_feedback
-- ---------------------------------------------------------------------------

create table public.roma_feedback (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  message_id      uuid references public.ai_messages (id) on delete set null,
  rating          text not null,
  reason          text,
  comment         text,
  shared          boolean not null default false,
  -- {"question": ..., "answer": ...}, copied from the person's own turn only while shared.
  shared_snapshot jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint roma_feedback_one_per_answer unique (user_id, message_id),
  constraint roma_feedback_rating check (rating in ('up', 'down')),
  constraint roma_feedback_reason check (reason in ('wrong_numbers', 'not_helpful', 'too_long', 'other')),
  constraint roma_feedback_comment check (char_length(comment) between 1 and 300),
  constraint roma_feedback_down_only check (rating = 'down' or (reason is null and comment is null and not shared)),
  constraint roma_feedback_snapshot check (
    (shared_snapshot is null) or (shared and jsonb_typeof(shared_snapshot) = 'object')
  )
);

create index roma_feedback_created_idx on public.roma_feedback (created_at desc);

comment on table public.roma_feedback is
  'Thumbs up / down on a Roma answer, one per person per answer. shared_snapshot (question and answer) only when the person ticked "Share this answer with the builder".';

create function public.roma_feedback_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_question text;
  v_answer   text;
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    -- The conversation was deleted (on delete set null): the shared text goes with it.
    if new.message_id is null then
      new.shared := false;
      new.shared_snapshot := null;
      return new;
    end if;
    new.message_id := old.message_id;
  else
    new.created_at := pg_catalog.now();
  end if;
  new.updated_at := pg_catalog.now();

  -- The caller's own turn (RLS on ai_messages limits this read to their rows).
  select m.question, m.answer into v_question, v_answer
    from public.ai_messages as m
   where m.id = new.message_id and m.user_id = new.user_id;
  if not found then
    raise exception 'Roma answer not found' using errcode = 'FC077';
  end if;

  if new.rating = 'up' then
    new.reason := null;
    new.comment := null;
    new.shared := false;
  else
    new.comment := nullif(pg_catalog.btrim(new.comment), '');
    if pg_catalog.char_length(new.comment) > 300 then
      raise exception 'Comment over 300 characters' using errcode = 'FC078';
    end if;
  end if;
  new.shared := coalesce(new.shared, false);
  new.shared_snapshot := case
    when new.shared then pg_catalog.jsonb_build_object('question', v_question, 'answer', v_answer)
  end;
  return new;
end;
$$;

create trigger roma_feedback_validate
  before insert or update on public.roma_feedback
  for each row execute function public.roma_feedback_validate();

-- Rates one of the caller's Roma answers, or changes their rating of it. SECURITY INVOKER. The
-- same call again gives the same row, so a double tap is harmless.
create function public.rate_roma_answer(
  p_message_id uuid,
  p_rating text,
  p_reason text default null,
  p_comment text default null,
  p_share boolean default false
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.roma_feedback as r (message_id, rating, reason, comment, shared)
  values (p_message_id, p_rating, p_reason, p_comment, coalesce(p_share, false))
  on conflict (user_id, message_id)
  do update set rating = excluded.rating, reason = excluded.reason, comment = excluded.comment, shared = excluded.shared;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants and row level security
-- ---------------------------------------------------------------------------

revoke all on table public.feedback, public.roma_feedback from anon, authenticated;

grant select on table public.feedback to authenticated;
grant insert (platform, app_version, kind, rating, message) on table public.feedback to authenticated;

grant select on table public.roma_feedback to authenticated;
grant insert (message_id, rating, reason, comment, shared) on table public.roma_feedback to authenticated;
grant update (rating, reason, comment, shared) on table public.roma_feedback to authenticated;

alter table public.feedback enable row level security;
alter table public.roma_feedback enable row level security;

create policy feedback_select_own on public.feedback
  for select to authenticated using ((select auth.uid()) = user_id);
create policy feedback_insert_own on public.feedback
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy roma_feedback_select_own on public.roma_feedback
  for select to authenticated using ((select auth.uid()) = user_id);
create policy roma_feedback_insert_own on public.roma_feedback
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy roma_feedback_update_own on public.roma_feedback
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke execute on function public.feedback_validate() from public, anon, authenticated;
revoke execute on function public.roma_feedback_validate() from public, anon, authenticated;
revoke execute on function public.rate_roma_answer(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.rate_roma_answer(uuid, text, text, text, boolean) to authenticated;
