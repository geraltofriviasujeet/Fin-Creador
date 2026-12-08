-- Sprint 14.8c: SIPs for mutual funds (owner brief, 2026-12-08).
--
-- An SIP is a plan on a mutual fund: an amount on a day of the month, from a start date, until
-- an optional end date, paid from an account or from none ("Don't take from any account").
-- Nothing posts by itself (as with recurring items): each instalment is due on its date and the
-- person records it (a purchase, public.investments, linked by sip_id and sip_date) or skips it.
-- Missed instalments stay due until recorded or skipped. We keep only the latest NAV, so the app
-- pre-fills it only when it is the instalment date's; otherwise the person types units or NAV.
--
-- Dates. Instalments fall on day_of_month, or on the month's last day when the month is shorter,
-- on or after start_date and on or before end_date (sip_is_occurrence; the database copy of
-- packages/domain/src/sip.ts). The day and start date never change (stop and set up another SIP
-- instead). A new SIP's first date can't be in the past: earlier purchases go in with "Add more".
--
-- Recording. The purchase is a normal investments row, so 14.8b's trigger posts its transfer
-- from the account paid from to Investments (not spending), noted "SIP · <fund>", and an edit or
-- delete of the purchase changes or removes that transfer. An instalment is recorded at most once
-- (unique sip_id, sip_date); deleting the purchase makes it due again. A skip can be undone
-- (deleted) and the instalment is due again.
--
-- Pause, stop. Pausing stamps paused_on (today): instalments from then on are not due. Resuming
-- skips the instalments that fell while paused ("Paused"), so they don't all come due at once.
-- Stop (stop_investment_sip) ends the SIP today; one with no purchase yet is deleted instead.
--
-- Deleting the person cascades to SIPs and skips (user_id references auth.users on delete
-- cascade; the purchases' link is checked at the end of that same statement).
--
-- Fund search (extended before merge, owner 2026-12-08). An SIP can be set up from the SIPs tab
-- on any fund, held or not: the holding appears when the first instalment is recorded. The
-- search (search_sip_funds) covers the AMFI schemes that can be bought by SIP: open-ended, not an
-- ETF and not a fixed maturity plan (closed-ended and interval schemes are left out). The daily
-- refresh-prices run fills the new instruments columns from the AMFI file (packages/domain
-- amfiSchemeFacts); until its first run after this migration they are null and nothing is found.
--
-- New error codes (mapped in packages/api/src/investments/sips.ts):
--   FC083 an SIP is only for a mutual fund that can be bought by SIP
--   FC084 the first instalment can't be before today
--   FC085 not a due date of this SIP (not one of its dates, in the future, while paused, or skipped)
--   FC086 this instalment is already recorded
-- Reused: FC001, FC002, FC003, FC008, FC009, FC010, FC022, FC029, FC038.

-- ---------------------------------------------------------------------------
-- Instruments: what the AMFI file says about a scheme (written by refresh-prices)
-- ---------------------------------------------------------------------------

alter table public.instruments
  add column fund_house      text,
  add column scheme_category text,
  add column scheme_type     text,
  add column plan            text,
  add column payout          text,
  -- Open-ended, not an ETF, not an FMP. Null until the refresh has classified the scheme.
  add column sip_eligible    boolean,
  add constraint instruments_fund_house_length check (fund_house is null or char_length(fund_house) between 1 and 120),
  add constraint instruments_scheme_category_length check (scheme_category is null or char_length(scheme_category) between 1 and 120),
  add constraint instruments_scheme_type check (scheme_type is null or scheme_type in ('open', 'close', 'interval')),
  add constraint instruments_plan check (plan is null or plan in ('direct', 'regular')),
  add constraint instruments_payout check (payout is null or payout in ('growth', 'idcw')),
  add constraint instruments_amfi_facts check (
    source = 'amfi' or (fund_house is null and scheme_category is null and scheme_type is null and plan is null and payout is null and sip_eligible is null)
  );

create index instruments_sip_eligible_idx on public.instruments (name) where sip_eligible;

comment on column public.instruments.sip_eligible is
  'AMFI only: can be bought by SIP (open-ended, not an ETF or FMP). Null until refresh-prices classifies it.';

-- The SIP fund search: like search_instruments (name words, scheme code or ISIN; prices at most
-- 30 days old), over SIP schemes only. The fund house counts as name words too.
create function public.search_sip_funds(p_query text, p_limit integer default 20)
returns setof public.instruments
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_query text := pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_query, ''), '\s+', ' ', 'g')));
  v_words text[];
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_since date := public.user_local_today((select auth.uid())) - 30;
begin
  if pg_catalog.char_length(v_query) not between 2 and 100 then
    return;
  end if;
  v_words := pg_catalog.string_to_array(v_query, ' ');

  return query
    select i.*
    from public.instruments as i
    where i.sip_eligible
      and i.source = 'amfi'
      and i.price_date >= v_since
      and (
        i.source_code = v_query
        or pg_catalog.lower(coalesce(i.isin, '')) = v_query
        or not exists (
          select 1 from pg_catalog.unnest(v_words) as w(word)
          where pg_catalog.strpos(pg_catalog.lower(i.name || ' ' || coalesce(i.fund_house, '')), w.word) = 0
        )
      )
    order by
      (i.source_code = v_query or pg_catalog.lower(coalesce(i.isin, '')) = v_query) desc,
      pg_catalog.strpos(pg_catalog.lower(i.name), v_query) = 1 desc,
      i.name,
      i.source_code
    limit v_limit;
end;
$$;

revoke execute on function public.search_sip_funds(text, integer) from public, anon;
grant execute on function public.search_sip_funds(text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Instalment dates
-- ---------------------------------------------------------------------------

-- Whether p_date is an instalment date: day p_day (or the month's last day when shorter), within
-- p_start..p_end (inclusive; no end when null). NULL-safe: any NULL date or day gives false.
create function public.sip_is_occurrence(p_day integer, p_start date, p_end date, p_date date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_date >= p_start
    and (p_end is null or p_date <= p_end)
    and pg_catalog.date_part('day', p_date::timestamp)::integer = least(
      p_day,
      pg_catalog.date_part('day', pg_catalog.date_trunc('month', p_date::timestamp) + interval '1 month - 1 day')::integer),
    false
  );
$$;

-- ---------------------------------------------------------------------------
-- investment_sips
-- ---------------------------------------------------------------------------

create table public.investment_sips (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  instrument_id   uuid not null references public.instruments (id) on delete restrict,
  amount_minor    bigint not null,
  day_of_month    smallint not null,
  start_date      date not null,
  end_date        date,
  -- Paid from; null = "Don't take from any account" (a recorded instalment moves no money).
  account_id      uuid,
  -- Paused since this date (set by the database to the person's today); null = running.
  paused_on       date,
  idempotency_key uuid not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint investment_sips_amount_range check (amount_minor > 0 and amount_minor <= 10000000000000),
  constraint investment_sips_day_range check (day_of_month between 1 and 31),
  constraint investment_sips_start_range check (start_date >= date '1970-01-01'),
  constraint investment_sips_end_after_start check (end_date is null or end_date >= start_date),
  constraint investment_sips_idempotency_unique unique (user_id, idempotency_key),
  constraint investment_sips_id_user_unique unique (id, user_id),
  constraint investment_sips_account_owned
    foreign key (account_id, user_id) references public.accounts (id, user_id)
);

create index investment_sips_user_idx on public.investment_sips (user_id, instrument_id);
create index investment_sips_instrument_idx on public.investment_sips (instrument_id);
create index investment_sips_account_idx on public.investment_sips (account_id) where account_id is not null;

comment on table public.investment_sips is
  'SIPs on mutual funds: amount, day of month, start and end dates, account paid from. Nothing posts by itself: each instalment is recorded (an investments row with sip_id) or skipped.';

-- ---------------------------------------------------------------------------
-- investment_sip_skips
-- ---------------------------------------------------------------------------

create table public.investment_sip_skips (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sip_id          uuid not null,
  occurrence_date date not null,
  reason          text,
  idempotency_key uuid not null,
  created_at      timestamptz not null default now(),

  constraint investment_sip_skips_reason_length
    check (reason is null or char_length(pg_catalog.btrim(reason)) between 1 and 200),
  constraint investment_sip_skips_once unique (sip_id, occurrence_date),
  constraint investment_sip_skips_idempotency_unique unique (user_id, idempotency_key),
  constraint investment_sip_skips_sip_owned
    foreign key (sip_id, user_id) references public.investment_sips (id, user_id) on delete cascade
);

create index investment_sip_skips_user_idx on public.investment_sip_skips (user_id);

comment on table public.investment_sip_skips is
  'SIP instalments the person skipped (nothing bought). Deleting the row (undo) makes the instalment due again.';

-- ---------------------------------------------------------------------------
-- Purchases: the SIP instalment they record
-- ---------------------------------------------------------------------------

alter table public.investments
  add column sip_id uuid,
  add column sip_date date,
  add constraint investments_sip_pair check ((sip_id is null) = (sip_date is null)),
  -- NO ACTION: an SIP with purchases is never deleted on its own (stop_investment_sip ends it
  -- instead). Deleting the person removes both in one statement, checked at its end.
  add constraint investments_sip_owned
    foreign key (sip_id, user_id) references public.investment_sips (id, user_id);

-- An instalment is recorded once; deleting the purchase makes it due again.
create unique index investments_sip_once on public.investments (sip_id, sip_date) where sip_id is not null;

comment on column public.investments.sip_id is 'The SIP whose instalment this purchase records (with sip_date). Set on insert only.';
comment on column public.investments.sip_date is 'The SIP instalment date this purchase records; buy_date is the date the units were bought.';

-- The latest instalment date handled (recorded or skipped), or null.
create function public.sip_last_handled(p_sip uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select max(d) from (
    select i.sip_date as d from public.investments as i where i.sip_id = p_sip
    union all
    select s.occurrence_date from public.investment_sip_skips as s where s.sip_id = p_sip
  ) as handled;
$$;

-- ---------------------------------------------------------------------------
-- Validation
-- ---------------------------------------------------------------------------

create function public.investment_sips_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_today date := public.user_local_today(new.user_id);
  v_account public.accounts;
  v_last date;
begin
  if tg_op = 'UPDATE' then
    if (new.id, new.user_id, new.instrument_id, new.day_of_month, new.start_date, new.idempotency_key, new.created_at)
       is distinct from
       (old.id, old.user_id, old.instrument_id, old.day_of_month, old.start_date, old.idempotency_key, old.created_at) then
      raise exception 'An SIP''s fund, day and start date can''t change' using errcode = 'FC009';
    end if;

    if new.end_date is distinct from old.end_date and new.end_date is not null then
      v_last := public.sip_last_handled(new.id);
      if v_last > new.end_date then
        raise exception 'The end date is before an instalment already handled (%)', v_last using errcode = 'FC022';
      end if;
    end if;

    -- Pause: stamped with today (resuming is investment_sips_resumed, after the update).
    if old.paused_on is null and new.paused_on is not null then
      new.paused_on := v_today;
    elsif old.paused_on is not null and new.paused_on is not null then
      new.paused_on := old.paused_on;
    end if;
  else
    if not exists (select 1 from public.instruments as i where i.id = new.instrument_id) then
      raise exception 'Instrument not found' using errcode = 'FC029';
    end if;
    -- A fund the refresh hasn't classified yet (sip_eligible null) is allowed: "Set up SIP" on
    -- a holding works before the first refresh after this migration.
    if not exists (select 1 from public.instruments as i where i.id = new.instrument_id and i.kind = 'fund' and i.sip_eligible is not false) then
      raise exception 'An SIP is only for a mutual fund that can be bought by SIP' using errcode = 'FC083';
    end if;
    if new.start_date < v_today then
      raise exception 'The first instalment can''t be before today' using errcode = 'FC084';
    end if;
    new.paused_on := null;
    new.created_at := pg_catalog.now();
  end if;

  if new.account_id is not null and (tg_op = 'INSERT' or new.account_id is distinct from old.account_id) then
    select * into v_account from public.accounts as a where a.id = new.account_id and a.user_id = new.user_id;
    if v_account.id is null then
      raise exception 'Account not found' using errcode = 'FC010';
    end if;
    if v_account.kind not in ('bank', 'cash', 'other') then
      raise exception 'Choose a bank, cash or other account' using errcode = 'FC038';
    end if;
    if v_account.archived_at is not null then
      raise exception 'Account is archived' using errcode = 'FC001';
    end if;
    if v_account.currency <> 'INR' then
      raise exception 'Investments are in INR: choose an INR account' using errcode = 'FC002';
    end if;
  end if;
  return new;
end;
$$;

create trigger investment_sips_validate
  before insert or update on public.investment_sips
  for each row execute function public.investment_sips_validate();

create trigger investment_sips_set_updated_at
  before update on public.investment_sips
  for each row execute function public.set_updated_at();

-- Resume: the instalments that fell while paused are skipped ("Paused"), so they don't all come
-- due at once. After the update, so the skips' check sees the SIP running again.
create function public.investment_sips_resumed()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_day date;
begin
  for v_day in
    select d::date from pg_catalog.generate_series(old.paused_on::timestamp, public.user_local_today(new.user_id)::timestamp, interval '1 day') as d
  loop
    if public.sip_is_occurrence(new.day_of_month, new.start_date, new.end_date, v_day)
       and not exists (select 1 from public.investments as i where i.sip_id = new.id and i.sip_date = v_day)
       and not exists (select 1 from public.investment_sip_skips as s where s.sip_id = new.id and s.occurrence_date = v_day) then
      insert into public.investment_sip_skips (sip_id, occurrence_date, reason, idempotency_key)
      values (new.id, v_day, 'Paused', pg_catalog.gen_random_uuid());
    end if;
  end loop;
  return null;
end;
$$;

create trigger investment_sips_resumed
  after update on public.investment_sips
  for each row when (old.paused_on is not null and new.paused_on is null)
  execute function public.investment_sips_resumed();

-- Shared by a purchase that records an instalment and a skip: p_date must be due now.
create function public.sip_check_due(p_sip uuid, p_user uuid, p_date date)
returns public.investment_sips
language plpgsql
stable
set search_path = ''
as $$
declare
  v_sip public.investment_sips;
begin
  select * into v_sip from public.investment_sips as s where s.id = p_sip and s.user_id = p_user;
  if v_sip.id is null then
    raise exception 'SIP not found' using errcode = 'FC008';
  end if;
  if not public.sip_is_occurrence(v_sip.day_of_month, v_sip.start_date, v_sip.end_date, p_date)
     or p_date > public.user_local_today(p_user)
     or (v_sip.paused_on is not null and p_date >= v_sip.paused_on) then
    raise exception 'Not a due date of this SIP' using errcode = 'FC085';
  end if;
  if exists (select 1 from public.investments as i where i.sip_id = p_sip and i.sip_date = p_date) then
    raise exception 'This instalment is already recorded' using errcode = 'FC086';
  end if;
  return v_sip;
end;
$$;

create function public.investment_sip_skips_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.sip_check_due(new.sip_id, new.user_id, new.occurrence_date);
  if exists (select 1 from public.investment_sip_skips as s where s.sip_id = new.sip_id and s.occurrence_date = new.occurrence_date) then
    raise exception 'This instalment is already skipped' using errcode = 'FC085';
  end if;
  new.created_at := pg_catalog.now();
  return new;
end;
$$;

create trigger investment_sip_skips_validate
  before insert on public.investment_sip_skips
  for each row execute function public.investment_sip_skips_validate();

-- A purchase that records an instalment: same fund, a due date not skipped. The link never
-- changes (no update grant; checked here too).
create function public.investments_sip_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_sip public.investment_sips;
begin
  if tg_op = 'UPDATE' then
    if (new.sip_id, new.sip_date) is distinct from (old.sip_id, old.sip_date) then
      raise exception 'A purchase''s SIP instalment can''t change' using errcode = 'FC009';
    end if;
    return new;
  end if;
  if new.sip_id is null then
    return new;
  end if;
  v_sip := public.sip_check_due(new.sip_id, new.user_id, new.sip_date);
  if v_sip.instrument_id <> new.instrument_id then
    raise exception 'This purchase is not of the SIP''s fund' using errcode = 'FC085';
  end if;
  if exists (select 1 from public.investment_sip_skips as s where s.sip_id = new.sip_id and s.occurrence_date = new.sip_date) then
    raise exception 'This instalment was skipped' using errcode = 'FC085';
  end if;
  return new;
end;
$$;

-- Fires before investments_validate and investments_with_transfer (name order).
create trigger investments_sip_validate
  before insert or update on public.investments
  for each row execute function public.investments_sip_validate();

-- ---------------------------------------------------------------------------
-- The transfer note (20261208120000's function, with "SIP · <fund>" for an instalment)
-- ---------------------------------------------------------------------------

create or replace function public.investment_transfer_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_sale boolean := tg_table_name = 'investment_sales';
  v_new jsonb := pg_catalog.to_jsonb(new);
  v_old jsonb;
  v_price_col text := case when v_sale then 'price_scaled' else 'buy_price_scaled' end;
  v_date_col text := case when v_sale then 'sold_on' else 'buy_date' end;
  v_price bigint := (v_new ->> v_price_col)::bigint;
  v_on date := (v_new ->> v_date_col)::date;
  v_sip boolean := (v_new ->> 'sip_id') is not null;
  v_amount numeric;
  v_account public.accounts;
  v_inv uuid;
  v_label text;
  v_replaced uuid;
  v_tx uuid;
begin
  if tg_op = 'UPDATE' then
    v_old := pg_catalog.to_jsonb(old);
    -- Set only here: whatever a client sends, the live transfer stays until it is replaced.
    new.transaction_id := old.transaction_id;
    if (new.units_scaled, v_price, v_on, new.account_id)
       is not distinct from (old.units_scaled, (v_old ->> v_price_col)::bigint, (v_old ->> v_date_col)::date, old.account_id) then
      return new;
    end if;
    if not v_sale and (v_old ->> 'archived_at') is not null then
      raise exception 'Holding is archived' using errcode = 'FC027';
    end if;
  else
    new.transaction_id := null;
  end if;

  -- Exact units × price is in 10^-8 rupees; numeric round() is half away from zero.
  v_amount := pg_catalog.round(new.units_scaled::numeric * v_price / 1000000);
  if v_amount <= 0 then
    new.account_id := null; -- bonus or gifted units (price 0): no money moved
  end if;

  if new.account_id is not null then
    select * into v_account from public.accounts as a where a.id = new.account_id and a.user_id = new.user_id;
    if v_account.id is null then
      raise exception 'Account not found' using errcode = 'FC010';
    end if;
    if v_account.kind not in ('bank', 'cash', 'other') then
      raise exception 'Choose a bank, cash or other account' using errcode = 'FC038';
    end if;
    if v_account.archived_at is not null and (tg_op = 'INSERT' or new.account_id is distinct from old.account_id) then
      raise exception 'Account is archived' using errcode = 'FC001';
    end if;
    if v_account.currency <> 'INR' then
      raise exception 'Investments are in INR: choose an INR account' using errcode = 'FC002';
    end if;
    if v_on < v_account.opening_balance_date then
      raise exception 'The date is before the account''s opening balance' using errcode = 'FC039';
    end if;
  end if;

  perform pg_catalog.set_config('fin_creador.investment_write', 'on', true);

  if tg_op = 'UPDATE' and old.transaction_id is not null then
    update public.transactions as t
    set voided_at = pg_catalog.now(), void_reason = 'Changed in Investments', void_idempotency_key = pg_catalog.gen_random_uuid()
    where t.id = old.transaction_id and t.voided_at is null
    returning t.id into v_replaced;
  end if;

  if new.account_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('investments_account:' || new.user_id::text, 0));
    select a.id into v_inv from public.accounts as a where a.user_id = new.user_id and a.kind = 'investments';
    if v_inv is null then
      insert into public.accounts (kind, name, currency, opening_balance_minor, opening_balance_date)
      values ('investments', 'Investments', 'INR', 0, date '1970-01-01')
      returning id into v_inv;
    end if;

    -- "Bought 200 IDBI" / "Sold 12.5 Axis Flexi Cap Fund": the ticker for shares and ETFs.
    select case when i.kind in ('share', 'etf') then coalesce(nullif(pg_catalog.btrim(i.symbol), ''), i.name) else i.name end
      into v_label
    from public.instruments as i where i.id = new.instrument_id;

    insert into public.transactions
      (type, amount_minor, currency, account_id, counter_account_id, occurred_on, note, idempotency_key, replaces_id)
    values (
      'transfer', v_amount::bigint, 'INR',
      case when v_sale then v_inv else v_account.id end,
      case when v_sale then v_account.id else v_inv end,
      v_on,
      pg_catalog.left(
        case
          when v_sip then 'SIP · ' || coalesce(v_label, 'mutual fund') -- 14.8c: "SIP · Axis Flexi Cap Fund"
          else (case when v_sale then 'Sold ' else 'Bought ' end)
            || pg_catalog.trim_scale(new.units_scaled::numeric / 10000)::text || ' ' || coalesce(v_label, 'investment')
        end, 280),
      pg_catalog.gen_random_uuid(),
      v_replaced
    )
    returning id into v_tx;
    new.transaction_id := v_tx;
  else
    new.transaction_id := null;
  end if;

  perform pg_catalog.set_config('fin_creador.investment_write', '', true);
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Stop
-- ---------------------------------------------------------------------------

-- Ends the SIP today: missed instalments before today stay due until recorded or skipped. An SIP
-- with no purchase yet is deleted (with its skips) instead. Returns 'stopped' or 'deleted'.
create function public.stop_investment_sip(p_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_sip public.investment_sips;
  v_today date;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select * into v_sip from public.investment_sips as s where s.id = p_id and s.user_id = v_uid for update;
  if v_sip.id is null then
    raise exception 'SIP not found' using errcode = 'FC008';
  end if;
  if not exists (select 1 from public.investments as i where i.sip_id = v_sip.id) then
    delete from public.investment_sips as s where s.id = v_sip.id;
    return 'deleted';
  end if;
  v_today := public.user_local_today(v_uid);
  -- A purchase exists, so start_date <= its date <= today: today is a valid end date.
  if v_sip.end_date is null or v_sip.end_date > v_today then
    update public.investment_sips as s set end_date = v_today where s.id = v_sip.id;
  end if;
  return 'stopped';
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------

revoke execute on function public.investment_sips_validate() from public, anon, authenticated;
revoke execute on function public.investment_sip_skips_validate() from public, anon, authenticated;
revoke execute on function public.investments_sip_validate() from public, anon, authenticated;
revoke execute on function public.investment_sips_resumed() from public, anon, authenticated;
-- Called inside the triggers as the signed-in person (RLS applies: only their own rows are seen).
revoke execute on function public.sip_check_due(uuid, uuid, date) from public, anon;
revoke execute on function public.sip_last_handled(uuid) from public, anon;
grant execute on function public.sip_check_due(uuid, uuid, date), public.sip_last_handled(uuid) to authenticated;
revoke execute on function public.stop_investment_sip(uuid) from public, anon;
grant execute on function public.stop_investment_sip(uuid) to authenticated;

grant insert (sip_id, sip_date) on table public.investments to authenticated;

revoke all on table public.investment_sips from anon, authenticated;
grant select on table public.investment_sips to authenticated;
grant insert (instrument_id, amount_minor, day_of_month, start_date, end_date, account_id, idempotency_key)
  on table public.investment_sips to authenticated;
grant update (amount_minor, end_date, account_id, paused_on) on table public.investment_sips to authenticated;

alter table public.investment_sips enable row level security;

create policy investment_sips_select_own on public.investment_sips
  for select to authenticated using ((select auth.uid()) = user_id);
create policy investment_sips_insert_own on public.investment_sips
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy investment_sips_update_own on public.investment_sips
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on table public.investment_sip_skips from anon, authenticated;
grant select, delete on table public.investment_sip_skips to authenticated;
grant insert (sip_id, occurrence_date, reason, idempotency_key) on table public.investment_sip_skips to authenticated;

alter table public.investment_sip_skips enable row level security;

create policy investment_sip_skips_select_own on public.investment_sip_skips
  for select to authenticated using ((select auth.uid()) = user_id);
create policy investment_sip_skips_insert_own on public.investment_sip_skips
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy investment_sip_skips_delete_own on public.investment_sip_skips
  for delete to authenticated using ((select auth.uid()) = user_id);
