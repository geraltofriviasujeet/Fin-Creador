-- Money lent (owner, decisions log 2026-11-28 "Money lent"; plan and SQL approved 2026-11-29).
--
-- Model (mirror of informal borrowing, 8b, with the sign reversed):
--   * Each lending owns an internal account of the new kind 'lent'. Its balance is what is
--     still owed to you (never below 0). It is not a money account (never in Total available,
--     pickers or the Income page) and not a liability; net worth adds it as "Owed to you".
--   * Lending = a transfer from a bank, cash or other account to the lent account (lowers that
--     account; not an expense). Money back = a transfer from the lent account into the chosen
--     account (raises it; not income). "Won't get it back" = an expense on the lent account,
--     category "Money not returned" (system key money_not_returned), for what is still owed:
--     the only point where lent money counts as spending.
--   * Amount, date and accounts live only on the ledger entries (single source of truth);
--     lendings / lending_events point at their current entry. An edit voids the entry and posts
--     a new one with replaces_id (the ledger's own edit history); a removal voids it.
--   * Owed = lent − received − written off = the lent account's balance (pgTAP checks both).
--   * The lent account opens on 1970-01-01 at 0, so its as-of date never has to move when the
--     lending's date is edited (FC011 locks it once entries exist). Its balance before the
--     lending is 0, which is true. Dates are checked against the lending, not this account.
--   * Everything on a lent account (accounts, transactions, recurring items) changes only
--     through the functions below, marked by the transaction-local setting
--     fin_creador.lending_write. It is separate from fin_creador.loan_write so the loan, card,
--     borrowing and statutory functions can never pay from or into a lent account.
--   * No helper functions: the account checks, the balance read and the voids are written out
--     in each function, so nothing but the eight Money lent functions below is callable.
--   * Profile currency only. The person is a name only (no digits); the note refuses a run of 4.
--   * Shortfall on lending (and on an edit that lends more): FC035 as everywhere, unless
--     p_allow_shortfall ("Lend anyway").
--   * No due_items: a return date is money coming in, not a bill. Coming up and the bell are
--     built in packages/domain from lending_progress (web PR).
--
-- New error codes (mapped in packages/api):
--   FC068 change this from Money lent            FC069 more than is still owed (detail = owed)
--   FC070 less than already received (detail)    FC071 nothing is owed
--   FC072 has money received or a write-off: can't be removed
--   FC073 undo "Won't get it back" first         FC074 date before the money was lent, or a
--                                                     lending date after money came back
-- Reused: FC001, FC002, FC003, FC005, FC007, FC008, FC009, FC010, FC014, FC017, FC035, FC038,
-- FC039, FC041, FC051.

-- ---------------------------------------------------------------------------
-- Accounts: the 'lent' kind
-- ---------------------------------------------------------------------------

alter table public.accounts drop constraint accounts_kind;
alter table public.accounts add constraint accounts_kind check (
  kind in ('bank', 'cash', 'other', 'lent') or public.is_liability_kind(kind)
);

-- Unchanged apart from the lent line (FC064 still names this constraint).
alter table public.accounts drop constraint accounts_opening_balance_sign;
alter table public.accounts add constraint accounts_opening_balance_sign check (
  kind = 'bank'
  or (public.is_liability_kind(kind) and opening_balance_minor <= 0)
  or (kind in ('cash', 'other') and opening_balance_minor >= 0)
  or (kind = 'lent' and opening_balance_minor = 0)
);

alter table public.accounts add constraint accounts_lent_no_number check (
  kind <> 'lent' or (last4 is null and institution is null)
);

create function public.accounts_lent_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.kind = 'lent' or (tg_op = 'UPDATE' and old.kind = 'lent'))
     and not coalesce(pg_catalog.current_setting('fin_creador.lending_write', true) = 'on', false) then
    raise exception 'This changes only from Money lent' using errcode = 'FC068';
  end if;
  return new;
end;
$$;

create trigger accounts_lent_guard
  before insert or update on public.accounts
  for each row execute function public.accounts_lent_guard();

-- Any entry touching a lent account (or a refund linked to one) is written only by the
-- functions below. The loan_write shortcut in transactions_liability_guard doesn't apply here.
create function public.transactions_lent_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('fin_creador.lending_write', true) = 'on', false) then
    return new;
  end if;
  if exists (
    select 1 from public.accounts as a
    where a.kind = 'lent'
      and (a.id in (new.account_id, new.counter_account_id)
           or (tg_op = 'UPDATE' and a.id in (old.account_id, old.counter_account_id)))
  ) or (new.refund_of_id is not null and exists (
    select 1 from public.transactions as t
    join public.accounts as a on a.id in (t.account_id, t.counter_account_id)
    where t.id = new.refund_of_id and a.kind = 'lent'
  )) then
    raise exception 'Change this from Money lent' using errcode = 'FC068';
  end if;
  return new;
end;
$$;

create trigger transactions_lent_guard
  before insert or update on public.transactions
  for each row execute function public.transactions_lent_guard();

create function public.recurring_rules_lent_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.accounts as a
    where a.kind = 'lent' and a.id in (new.account_id, new.counter_account_id)
  ) then
    raise exception 'Money lent can''t repeat' using errcode = 'FC068';
  end if;
  return new;
end;
$$;

create trigger recurring_rules_lent_guard
  before insert or update on public.recurring_rules
  for each row execute function public.recurring_rules_lent_guard();

-- ---------------------------------------------------------------------------
-- Category: Money not returned (system key money_not_returned)
-- ---------------------------------------------------------------------------

alter table public.categories drop constraint categories_system_key;
alter table public.categories add constraint categories_system_key check (
  system_key is null or (kind = 'expense' and system_key in (
    'loan_interest', 'loan_fees', 'taxes', 'fines_penalties', 'bank_charges', 'money_not_returned'
  ))
);

comment on column public.categories.system_key is
  'Set on the categories the app posts to itself (loan_interest, loan_fees, taxes, fines_penalties, bank_charges, money_not_returned). They can be renamed, not archived.';

-- Replaces the 20261029180000 version: one more key and name; created on first use only
-- (not added to every user's defaults). loan_category_id(key) passes any key through.
create or replace function public.system_category_id(p_user_id uuid, p_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_id uuid;
begin
  if p_user_id is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  v_name := case p_key
              when 'loan_interest' then 'Loan interest'
              when 'loan_fees' then 'Loan fees & charges'
              when 'taxes' then 'Taxes'
              when 'fines_penalties' then 'Fines & penalties'
              when 'bank_charges' then 'Bank charges & interest'
              when 'money_not_returned' then 'Money not returned'
            end;
  if v_name is null then
    raise exception 'Unknown category key' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('loan_category:' || p_user_id::text, 0));

  select c.id into v_id from public.categories as c where c.user_id = p_user_id and c.system_key = p_key;
  if v_id is not null then
    return v_id;
  end if;

  select c.id into v_id from public.categories as c
  where c.user_id = p_user_id and c.kind = 'expense' and c.system_key is null
    and pg_catalog.lower(pg_catalog.btrim(c.name)) = pg_catalog.lower(v_name)
  order by (c.archived_at is null) desc, c.archived_at desc nulls first, c.created_at desc
  limit 1;
  if v_id is not null then
    update public.categories as c set system_key = p_key, archived_at = null where c.id = v_id;
    return v_id;
  end if;

  insert into public.categories (user_id, kind, name, icon, is_default, system_key)
  values (p_user_id, 'expense', v_name, 'bills', true, p_key)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.lendings (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The lent account: its balance is what is still owed.
  account_id           uuid not null,
  person               text not null,
  note                 text,
  currency             text not null,
  -- The live lending entry (a transfer from the paying account to account_id): the amount,
  -- the date and the account it came from are read from it.
  lend_transaction_id  uuid not null,
  expected_on          date,
  idempotency_key      uuid not null,
  voided_at            timestamptz,
  void_reason          text,
  void_idempotency_key uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  constraint lendings_id_user_unique unique (id, user_id),
  constraint lendings_account_unique unique (account_id),
  constraint lendings_lend_transaction_unique unique (lend_transaction_id),
  constraint lendings_idempotency_unique unique (user_id, idempotency_key),
  constraint lendings_void_idempotency_unique unique (user_id, void_idempotency_key),
  constraint lendings_account_owned
    foreign key (account_id, user_id) references public.accounts (id, user_id) on delete cascade,
  constraint lendings_lend_transaction_owned
    foreign key (lend_transaction_id, user_id) references public.transactions (id, user_id),
  constraint lendings_person check (char_length(btrim(person)) between 1 and 80 and not public.has_digit(person, 1)),
  constraint lendings_note check (note is null or (char_length(btrim(note)) between 1 and 120 and not public.has_digit(note, 4))),
  constraint lendings_currency_format check (currency ~ '^[A-Z]{3}$'),
  constraint lendings_expected_range check (expected_on is null or expected_on >= date '1970-01-01'),
  constraint lendings_void_key_with_void check ((voided_at is null) = (void_idempotency_key is null)),
  constraint lendings_void_reason check (
    void_reason is null or (voided_at is not null and char_length(btrim(void_reason)) between 1 and 200)
  )
);

create index lendings_user_idx on public.lendings (user_id) where voided_at is null;
create index lendings_expected_idx on public.lendings (user_id, expected_on) where voided_at is null and expected_on is not null;

comment on table public.lendings is
  'Money lent to a person. Owed = balance of account_id (kind lent). Written only by the Money lent functions.';

create table public.lending_events (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lending_id           uuid not null,
  -- received: a transfer from the lent account into a money account (not income).
  -- written_off: an expense on the lent account, "Money not returned".
  kind                 text not null,
  -- The live entry; an edit moves this to the new version (replaces_id on transactions).
  transaction_id       uuid not null,
  idempotency_key      uuid not null,
  voided_at            timestamptz,
  void_reason          text,
  void_idempotency_key uuid,
  created_at           timestamptz not null default now(),

  constraint lending_events_id_user_unique unique (id, user_id),
  constraint lending_events_transaction_unique unique (transaction_id),
  constraint lending_events_idempotency_unique unique (user_id, idempotency_key),
  constraint lending_events_void_idempotency_unique unique (user_id, void_idempotency_key),
  constraint lending_events_lending_owned
    foreign key (lending_id, user_id) references public.lendings (id, user_id) on delete cascade,
  constraint lending_events_transaction_owned
    foreign key (transaction_id, user_id) references public.transactions (id, user_id),
  constraint lending_events_kind check (kind in ('received', 'written_off')),
  constraint lending_events_void_key_with_void check ((voided_at is null) = (void_idempotency_key is null)),
  constraint lending_events_void_reason check (
    void_reason is null or (voided_at is not null and char_length(btrim(void_reason)) between 1 and 200)
  )
);

create index lending_events_lending_idx on public.lending_events (lending_id);
-- At most one live write-off per lending.
create unique index lending_events_one_write_off on public.lending_events (lending_id)
  where kind = 'written_off' and voided_at is null;

comment on table public.lending_events is
  'Money received back on a lending, or the rest marked "won''t get it back". Written only by the Money lent functions.';

-- Guards: only the functions write; identity never changes; a void is final.
create function public.lendings_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(pg_catalog.current_setting('fin_creador.lending_write', true) = 'on', false) then
    raise exception 'Money lent changes only through its functions' using errcode = 'FC068';
  end if;
  if tg_op = 'UPDATE' then
    if old.voided_at is not null then
      raise exception 'This entry was removed' using errcode = 'FC005';
    end if;
    if (new.id, new.user_id, new.account_id, new.currency, new.idempotency_key, new.created_at)
       is distinct from (old.id, old.user_id, old.account_id, old.currency, old.idempotency_key, old.created_at) then
      raise exception 'A lending''s identity can''t change' using errcode = 'FC009';
    end if;
    if new.voided_at is not null then
      new.voided_at := pg_catalog.now();
    end if;
  else
    if new.currency is distinct from (select p.currency from public.profiles as p where p.id = new.user_id) then
      raise exception 'Money lent uses your profile currency' using errcode = 'FC002';
    end if;
    new.voided_at := null;
    new.void_reason := null;
    new.void_idempotency_key := null;
    new.created_at := pg_catalog.now();
  end if;
  new.person := pg_catalog.btrim(pg_catalog.regexp_replace(new.person, '\s+', ' ', 'g'));
  new.note := nullif(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(new.note, ''), '\s+', ' ', 'g')), '');
  return new;
end;
$$;

create trigger lendings_guard
  before insert or update on public.lendings
  for each row execute function public.lendings_guard();

create trigger lendings_set_updated_at
  before update on public.lendings
  for each row execute function public.set_updated_at();

create function public.lending_events_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(pg_catalog.current_setting('fin_creador.lending_write', true) = 'on', false) then
    raise exception 'Money lent changes only through its functions' using errcode = 'FC068';
  end if;
  if tg_op = 'UPDATE' then
    if old.voided_at is not null then
      raise exception 'This entry was removed' using errcode = 'FC005';
    end if;
    if (new.id, new.user_id, new.lending_id, new.kind, new.idempotency_key, new.created_at)
       is distinct from (old.id, old.user_id, old.lending_id, old.kind, old.idempotency_key, old.created_at) then
      raise exception 'This entry''s identity can''t change' using errcode = 'FC009';
    end if;
    if new.voided_at is not null then
      new.voided_at := pg_catalog.now();
    end if;
  else
    new.voided_at := null;
    new.void_reason := null;
    new.void_idempotency_key := null;
    new.created_at := pg_catalog.now();
  end if;
  return new;
end;
$$;

create trigger lending_events_guard
  before insert or update on public.lending_events
  for each row execute function public.lending_events_guard();

-- ---------------------------------------------------------------------------
-- lending_progress: one row per live lending (invoker: RLS applies)
-- ---------------------------------------------------------------------------

create view public.lending_progress
with (security_invoker = true)
as
select
  l.id                as lending_id,
  l.user_id,
  l.account_id,
  l.person,
  l.note,
  l.currency,
  l.expected_on,
  l.created_at,
  t.amount_minor      as lent_minor,
  t.occurred_on       as lent_on,
  t.account_id        as from_account_id,
  coalesce(r.received_minor, 0)::bigint as received_minor,
  coalesce(r.received_count, 0)::integer as received_count,
  r.last_received_on,
  coalesce(w.amount_minor, 0)::bigint as written_off_minor,
  w.occurred_on       as written_off_on,
  (t.amount_minor - coalesce(r.received_minor, 0) - coalesce(w.amount_minor, 0))::bigint as owed_minor,
  case
    when w.amount_minor is not null then 'written_off'
    when t.amount_minor - coalesce(r.received_minor, 0) = 0 then 'settled'
    else 'open'
  end as status
from public.lendings as l
join public.transactions as t on t.id = l.lend_transaction_id
left join lateral (
  select sum(rt.amount_minor) as received_minor, count(*) as received_count, max(rt.occurred_on) as last_received_on
  from public.lending_events as e
  join public.transactions as rt on rt.id = e.transaction_id
  where e.lending_id = l.id and e.kind = 'received' and e.voided_at is null
) as r on true
left join lateral (
  select wt.amount_minor, wt.occurred_on
  from public.lending_events as e
  join public.transactions as wt on wt.id = e.transaction_id
  where e.lending_id = l.id and e.kind = 'written_off' and e.voided_at is null
) as w on true
where l.voided_at is null;

comment on view public.lending_progress is
  'Live lendings with received, written off and still owed. owed_minor equals the lent account''s balance.';

-- ---------------------------------------------------------------------------
-- lend_money
-- ---------------------------------------------------------------------------

-- Lends p_amount_minor from p_from_account_id on p_lent_on, once per request key.
create function public.lend_money(
  p_idempotency_key uuid,
  p_person text,
  p_amount_minor bigint,
  p_from_account_id uuid,
  p_lent_on date,
  p_expected_on date default null,
  p_note text default null,
  p_allow_shortfall boolean default false
)
returns public.lendings
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_person text := pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_person, ''), '\s+', ' ', 'g'));
  v_note text := nullif(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), '');
  v_currency text;
  v_from public.accounts;
  v_lent public.accounts;
  v_tx public.transactions;
  v_lending public.lendings;
  v_balance bigint;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text || p_idempotency_key::text, 0));

  select * into v_lending from public.lendings as l where l.user_id = v_uid and l.idempotency_key = p_idempotency_key;
  if v_lending.id is not null then
    select * into v_tx from public.transactions as t where t.user_id = v_uid and t.idempotency_key = p_idempotency_key;
    if (v_lending.person, v_lending.note, v_lending.expected_on, v_tx.amount_minor, v_tx.account_id, v_tx.occurred_on)
       is distinct from (v_person, v_note, p_expected_on, p_amount_minor, p_from_account_id, p_lent_on) then
      raise exception 'This request key was already used for a different entry' using errcode = 'FC007';
    end if;
    return v_lending;
  end if;

  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 10000000000000 then
    raise exception 'Enter an amount' using errcode = '23514';
  end if;
  select p.currency into v_currency from public.profiles as p where p.id = v_uid;
  if v_currency is null then
    raise exception 'Profile not found' using errcode = 'FC010';
  end if;

  select * into v_from from public.accounts as a where a.id = p_from_account_id for update;
  if v_from.id is null then
    raise exception 'Account not found' using errcode = 'FC010';
  end if;
  if v_from.kind not in ('bank', 'cash', 'other') then
    raise exception 'Choose a bank, cash or other account' using errcode = 'FC038';
  end if;
  if v_from.archived_at is not null then
    raise exception 'Account is archived' using errcode = 'FC001';
  end if;
  if v_from.currency <> v_currency then
    raise exception 'Currency must match the account (%)', v_from.currency using errcode = 'FC002';
  end if;
  if p_lent_on is null or p_lent_on > public.user_local_today(v_uid) then
    raise exception 'Date cannot be in the future' using errcode = 'FC003';
  end if;
  if p_lent_on < v_from.opening_balance_date then
    raise exception 'The date is before the account''s opening balance' using errcode = 'FC039';
  end if;
  if p_expected_on is not null and p_expected_on < p_lent_on then
    raise exception 'The return date is before the money was lent' using errcode = 'FC051';
  end if;

  select v_from.opening_balance_minor + b.inflow_minor - b.outflow_minor into v_balance
  from public.account_balances as b where b.account_id = v_from.id;
  if v_balance < p_amount_minor and not coalesce(p_allow_shortfall, false) then
    raise exception 'Not enough money in this account' using errcode = 'FC035', detail = (p_amount_minor - v_balance)::text;
  end if;

  perform pg_catalog.set_config('fin_creador.lending_write', 'on', true);

  insert into public.accounts (kind, name, currency, opening_balance_minor, opening_balance_date)
  values ('lent', pg_catalog.left(v_person, 80), v_currency, 0, date '1970-01-01')
  returning * into v_lent;

  -- The entry takes the request key, so a retry finds it (above).
  insert into public.transactions (type, amount_minor, currency, account_id, counter_account_id, occurred_on, note, idempotency_key)
  values ('transfer', p_amount_minor, v_currency, v_from.id, v_lent.id, p_lent_on, 'Lent · ' || v_person, p_idempotency_key)
  returning * into v_tx;

  insert into public.lendings (account_id, person, note, currency, lend_transaction_id, expected_on, idempotency_key)
  values (v_lent.id, v_person, v_note, v_currency, v_tx.id, p_expected_on, p_idempotency_key)
  returning * into v_lending;

  perform pg_catalog.set_config('fin_creador.lending_write', '', true);
  return v_lending;
end;
$$;

-- ---------------------------------------------------------------------------
-- update_lending (person, note, expected return date) and edit_lending_money
-- ---------------------------------------------------------------------------

create function public.update_lending(p_lending_id uuid, p_person text, p_expected_on date default null, p_note text default null)
returns public.lendings
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lending public.lendings;
  v_lent_on date;
begin
  select * into v_lending from public.lendings as l where l.id = p_lending_id and l.voided_at is null for update;
  if v_lending.id is null then
    raise exception 'Entry not found' using errcode = 'FC008';
  end if;
  select t.occurred_on into v_lent_on from public.transactions as t where t.id = v_lending.lend_transaction_id;
  if p_expected_on is not null and p_expected_on < v_lent_on then
    raise exception 'The return date is before the money was lent' using errcode = 'FC051';
  end if;
  if p_expected_on is distinct from v_lending.expected_on and p_expected_on < public.user_local_today(v_lending.user_id) then
    raise exception 'The return date can''t be in the past' using errcode = 'FC041';
  end if;

  perform pg_catalog.set_config('fin_creador.lending_write', 'on', true);
  update public.lendings as l
  set person = p_person, note = p_note, expected_on = p_expected_on
  where l.id = v_lending.id
  returning * into v_lending;
  update public.accounts as a set name = pg_catalog.left(v_lending.person, 80) where a.id = v_lending.account_id;
  perform pg_catalog.set_config('fin_creador.lending_write', '', true);
  return v_lending;
end;
$$;

-- Changes the amount, the date or the account it came from: the entry is voided and a new
-- version posted (replaces_id). Not below what was received; not dated after money came back;
-- not while "won't get it back" stands.
create function public.edit_lending_money(
  p_lending_id uuid,
  p_idempotency_key uuid,
  p_amount_minor bigint,
  p_from_account_id uuid,
  p_lent_on date,
  p_allow_shortfall boolean default false
)
returns public.lendings
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lending public.lendings;
  v_old public.transactions;
  v_new public.transactions;
  v_from public.accounts;
  v_progress public.lending_progress;
  v_first_back date;
  v_available bigint;
begin
  select * into v_lending from public.lendings as l where l.id = p_lending_id and l.voided_at is null for update;
  if v_lending.id is null then
    raise exception 'Entry not found' using errcode = 'FC008';
  end if;
  select * into v_old from public.transactions as t where t.id = v_lending.lend_transaction_id;

  -- A retry of a saved edit; a key already used elsewhere means the entry moved on.
  if v_old.idempotency_key = p_idempotency_key then
    if (v_old.amount_minor, v_old.account_id, v_old.occurred_on) is distinct from (p_amount_minor, p_from_account_id, p_lent_on) then
      raise exception 'This request key was already used for a different entry' using errcode = 'FC007';
    end if;
    return v_lending;
  end if;
  if exists (select 1 from public.transactions as t where t.user_id = v_lending.user_id and t.idempotency_key = p_idempotency_key) then
    raise exception 'This entry was changed elsewhere' using errcode = 'FC014';
  end if;
  if (v_old.amount_minor, v_old.account_id, v_old.occurred_on) is not distinct from (p_amount_minor, p_from_account_id, p_lent_on) then
    raise exception 'Nothing has changed' using errcode = 'FC017';
  end if;

  select * into v_progress from public.lending_progress as p where p.lending_id = v_lending.id;
  if v_progress.written_off_minor > 0 then
    raise exception 'Undo "won''t get it back" first' using errcode = 'FC073';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 10000000000000 then
    raise exception 'Enter an amount' using errcode = '23514';
  end if;
  if p_amount_minor < v_progress.received_minor then
    raise exception 'Less than you have already received' using errcode = 'FC070', detail = v_progress.received_minor::text;
  end if;
  select min(t.occurred_on) into v_first_back
  from public.lending_events as e join public.transactions as t on t.id = e.transaction_id
  where e.lending_id = v_lending.id and e.voided_at is null;
  if p_lent_on > v_first_back then
    raise exception 'The date is after money came back' using errcode = 'FC074';
  end if;
  if v_lending.expected_on is not null and v_lending.expected_on < p_lent_on then
    raise exception 'The return date is before the money was lent' using errcode = 'FC051';
  end if;

  select * into v_from from public.accounts as a where a.id = p_from_account_id for update;
  if v_from.id is null then
    raise exception 'Account not found' using errcode = 'FC010';
  end if;
  if v_from.kind not in ('bank', 'cash', 'other') then
    raise exception 'Choose a bank, cash or other account' using errcode = 'FC038';
  end if;
  if v_from.archived_at is not null and v_from.id <> v_old.account_id then
    raise exception 'Account is archived' using errcode = 'FC001';
  end if;
  if v_from.currency <> v_lending.currency then
    raise exception 'Currency must match the account (%)', v_from.currency using errcode = 'FC002';
  end if;
  if p_lent_on is null or p_lent_on > public.user_local_today(v_lending.user_id) then
    raise exception 'Date cannot be in the future' using errcode = 'FC003';
  end if;
  if p_lent_on < v_from.opening_balance_date then
    raise exception 'The date is before the account''s opening balance' using errcode = 'FC039';
  end if;

  -- The old entry gives its amount back to its account when voided.
  select v_from.opening_balance_minor + b.inflow_minor - b.outflow_minor
         + case when v_from.id = v_old.account_id then v_old.amount_minor else 0 end
  into v_available
  from public.account_balances as b where b.account_id = v_from.id;
  if v_available < p_amount_minor and not coalesce(p_allow_shortfall, false) then
    raise exception 'Not enough money in this account' using errcode = 'FC035', detail = (p_amount_minor - v_available)::text;
  end if;

  perform pg_catalog.set_config('fin_creador.lending_write', 'on', true);
  update public.transactions as t
  set voided_at = pg_catalog.now(), void_reason = 'Edited', void_idempotency_key = pg_catalog.gen_random_uuid()
  where t.id = v_old.id;
  insert into public.transactions (type, amount_minor, currency, account_id, counter_account_id, occurred_on, note, idempotency_key, replaces_id)
  values ('transfer', p_amount_minor, v_lending.currency, v_from.id, v_lending.account_id, p_lent_on, 'Lent · ' || v_lending.person,
          p_idempotency_key, v_old.id)
  returning * into v_new;
  update public.lendings as l set lend_transaction_id = v_new.id where l.id = v_lending.id returning * into v_lending;
  perform pg_catalog.set_config('fin_creador.lending_write', '', true);
  return v_lending;
end;
$$;

-- ---------------------------------------------------------------------------
-- receive_lent_money, edit_lent_receipt
-- ---------------------------------------------------------------------------

create function public.receive_lent_money(
  p_lending_id uuid,
  p_idempotency_key uuid,
  p_account_id uuid,
  p_received_on date,
  p_amount_minor bigint
)
returns public.lending_events
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lending public.lendings;
  v_progress public.lending_progress;
  v_event public.lending_events;
  v_tx public.transactions;
  v_into public.accounts;
begin
  select * into v_lending from public.lendings as l where l.id = p_lending_id and l.voided_at is null for update;
  if v_lending.id is null then
    raise exception 'Entry not found' using errcode = 'FC008';
  end if;
  select * into v_event from public.lending_events as e where e.user_id = v_lending.user_id and e.idempotency_key = p_idempotency_key;
  if v_event.id is not null then
    select * into v_tx from public.transactions as t where t.id = v_event.transaction_id;
    if (v_event.lending_id, v_event.kind, v_tx.counter_account_id, v_tx.occurred_on, v_tx.amount_minor)
       is distinct from (v_lending.id, 'received', p_account_id, p_received_on, p_amount_minor) then
      raise exception 'This request key was already used for a different entry' using errcode = 'FC007';
    end if;
    return v_event;
  end if;

  select * into v_progress from public.lending_progress as p where p.lending_id = v_lending.id;
  if v_progress.written_off_minor > 0 then
    raise exception 'Undo "won''t get it back" first' using errcode = 'FC073';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Enter an amount' using errcode = '23514';
  end if;
  if p_amount_minor > v_progress.owed_minor then
    raise exception 'More than is still owed' using errcode = 'FC069', detail = v_progress.owed_minor::text;
  end if;
  if p_received_on < v_progress.lent_on then
    raise exception 'The date is before the money was lent' using errcode = 'FC074';
  end if;

  select * into v_into from public.accounts as a where a.id = p_account_id for update;
  if v_into.id is null then
    raise exception 'Account not found' using errcode = 'FC010';
  end if;
  if v_into.kind not in ('bank', 'cash', 'other') then
    raise exception 'Choose a bank, cash or other account' using errcode = 'FC038';
  end if;
  if v_into.archived_at is not null then
    raise exception 'Account is archived' using errcode = 'FC001';
  end if;
  if v_into.currency <> v_lending.currency then
    raise exception 'Currency must match the account (%)', v_into.currency using errcode = 'FC002';
  end if;
  if p_received_on is null or p_received_on > public.user_local_today(v_lending.user_id) then
    raise exception 'Date cannot be in the future' using errcode = 'FC003';
  end if;
  if p_received_on < v_into.opening_balance_date then
    raise exception 'The date is before the account''s opening balance' using errcode = 'FC039';
  end if;

  perform pg_catalog.set_config('fin_creador.lending_write', 'on', true);
  insert into public.transactions (type, amount_minor, currency, account_id, counter_account_id, occurred_on, note, idempotency_key)
  values ('transfer', p_amount_minor, v_lending.currency, v_lending.account_id, v_into.id, p_received_on,
          'Received back · ' || v_lending.person, pg_catalog.gen_random_uuid())
  returning * into v_tx;
  insert into public.lending_events (lending_id, kind, transaction_id, idempotency_key)
  values (v_lending.id, 'received', v_tx.id, p_idempotency_key)
  returning * into v_event;
  perform pg_catalog.set_config('fin_creador.lending_write', '', true);
  return v_event;
end;
$$;

create function public.edit_lent_receipt(
  p_event_id uuid,
  p_idempotency_key uuid,
  p_account_id uuid,
  p_received_on date,
  p_amount_minor bigint
)
returns public.lending_events
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event public.lending_events;
  v_lending public.lendings;
  v_progress public.lending_progress;
  v_old public.transactions;
  v_new public.transactions;
  v_into public.accounts;
begin
  select * into v_event from public.lending_events as e where e.id = p_event_id and e.kind = 'received';
  if v_event.id is null then
    raise exception 'Entry not found' using errcode = 'FC008';
  end if;
  select * into v_lending from public.lendings as l where l.id = v_event.lending_id and l.voided_at is null for update;
  select * into v_event from public.lending_events as e where e.id = p_event_id for update;
  if v_lending.id is null or v_event.voided_at is not null then
    raise exception 'This entry was removed' using errcode = 'FC005';
  end if;
  select * into v_old from public.transactions as t where t.id = v_event.transaction_id;

  if v_old.idempotency_key = p_idempotency_key then
    if (v_old.counter_account_id, v_old.occurred_on, v_old.amount_minor) is distinct from (p_account_id, p_received_on, p_amount_minor) then
      raise exception 'This request key was already used for a different entry' using errcode = 'FC007';
    end if;
    return v_event;
  end if;
  if exists (select 1 from public.transactions as t where t.user_id = v_lending.user_id and t.idempotency_key = p_idempotency_key) then
    raise exception 'This entry was changed elsewhere' using errcode = 'FC014';
  end if;
  if (v_old.counter_account_id, v_old.occurred_on, v_old.amount_minor) is not distinct from (p_account_id, p_received_on, p_amount_minor) then
    raise exception 'Nothing has changed' using errcode = 'FC017';
  end if;

  select * into v_progress from public.lending_progress as p where p.lending_id = v_lending.id;
  if v_progress.written_off_minor > 0 then
    raise exception 'Undo "won''t get it back" first' using errcode = 'FC073';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Enter an amount' using errcode = '23514';
  end if;
  if p_amount_minor > v_progress.owed_minor + v_old.amount_minor then
    raise exception 'More than is still owed' using errcode = 'FC069', detail = (v_progress.owed_minor + v_old.amount_minor)::text;
  end if;
  if p_received_on < v_progress.lent_on then
    raise exception 'The date is before the money was lent' using errcode = 'FC074';
  end if;

  select * into v_into from public.accounts as a where a.id = p_account_id for update;
  if v_into.id is null then
    raise exception 'Account not found' using errcode = 'FC010';
  end if;
  if v_into.kind not in ('bank', 'cash', 'other') then
    raise exception 'Choose a bank, cash or other account' using errcode = 'FC038';
  end if;
  if v_into.archived_at is not null and v_into.id <> v_old.counter_account_id then
    raise exception 'Account is archived' using errcode = 'FC001';
  end if;
  if v_into.currency <> v_lending.currency then
    raise exception 'Currency must match the account (%)', v_into.currency using errcode = 'FC002';
  end if;
  if p_received_on is null or p_received_on > public.user_local_today(v_lending.user_id) then
    raise exception 'Date cannot be in the future' using errcode = 'FC003';
  end if;
  if p_received_on < v_into.opening_balance_date then
    raise exception 'The date is before the account''s opening balance' using errcode = 'FC039';
  end if;

  perform pg_catalog.set_config('fin_creador.lending_write', 'on', true);
  update public.transactions as t
  set voided_at = pg_catalog.now(), void_reason = 'Edited', void_idempotency_key = pg_catalog.gen_random_uuid()
  where t.id = v_old.id;
  insert into public.transactions (type, amount_minor, currency, account_id, counter_account_id, occurred_on, note, idempotency_key, replaces_id)
  values ('transfer', p_amount_minor, v_lending.currency, v_lending.account_id, v_into.id, p_received_on,
          'Received back · ' || v_lending.person, p_idempotency_key, v_old.id)
  returning * into v_new;
  update public.lending_events as e set transaction_id = v_new.id where e.id = v_event.id returning * into v_event;
  perform pg_catalog.set_config('fin_creador.lending_write', '', true);
  return v_event;
end;
$$;

-- ---------------------------------------------------------------------------
-- write_off_lending ("Won't get it back"), void_lending_event (undo), remove_lending
-- ---------------------------------------------------------------------------

-- Everything still owed becomes an expense "Money not returned" on the lent account, dated
-- p_on (default today): not before the lending or the last money received, not in the future.
create function public.write_off_lending(p_lending_id uuid, p_idempotency_key uuid, p_on date default null)
returns public.lending_events
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lending public.lendings;
  v_progress public.lending_progress;
  v_event public.lending_events;
  v_tx public.transactions;
  v_on date;
begin
  select * into v_lending from public.lendings as l where l.id = p_lending_id and l.voided_at is null for update;
  if v_lending.id is null then
    raise exception 'Entry not found' using errcode = 'FC008';
  end if;
  select * into v_event from public.lending_events as e where e.user_id = v_lending.user_id and e.idempotency_key = p_idempotency_key;
  if v_event.id is not null then
    if (v_event.lending_id, v_event.kind) is distinct from (v_lending.id, 'written_off') then
      raise exception 'This request key was already used for a different entry' using errcode = 'FC007';
    end if;
    return v_event;
  end if;

  v_on := coalesce(p_on, public.user_local_today(v_lending.user_id));
  select * into v_progress from public.lending_progress as p where p.lending_id = v_lending.id;
  if v_progress.written_off_minor > 0 or v_progress.owed_minor <= 0 then
    raise exception 'Nothing is owed' using errcode = 'FC071';
  end if;
  if v_on > public.user_local_today(v_lending.user_id) then
    raise exception 'Date cannot be in the future' using errcode = 'FC003';
  end if;
  if v_on < greatest(v_progress.lent_on, coalesce(v_progress.last_received_on, v_progress.lent_on)) then
    raise exception 'The date is before the money was lent or last received' using errcode = 'FC074';
  end if;

  perform pg_catalog.set_config('fin_creador.lending_write', 'on', true);
  insert into public.transactions (type, amount_minor, currency, account_id, category_id, occurred_on, note, idempotency_key)
  values ('expense', v_progress.owed_minor, v_lending.currency, v_lending.account_id,
          public.loan_category_id('money_not_returned'), v_on, 'Won''t get back · ' || v_lending.person, pg_catalog.gen_random_uuid())
  returning * into v_tx;
  insert into public.lending_events (lending_id, kind, transaction_id, idempotency_key)
  values (v_lending.id, 'written_off', v_tx.id, p_idempotency_key)
  returning * into v_event;
  perform pg_catalog.set_config('fin_creador.lending_write', '', true);
  return v_event;
end;
$$;

-- Removes money received (or undoes "won't get it back") with its entry. A receipt can't be
-- removed while a write-off stands (FC073). A retry with the same key returns it.
create function public.void_lending_event(p_event_id uuid, p_idempotency_key uuid, p_reason text default null)
returns public.lending_events
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_event public.lending_events;
  v_lending public.lendings;
  v_reason text := nullif(pg_catalog.btrim(coalesce(p_reason, '')), '');
begin
  select * into v_event from public.lending_events as e where e.id = p_event_id;
  if v_event.id is null then
    raise exception 'Entry not found' using errcode = 'FC008';
  end if;
  select * into v_lending from public.lendings as l where l.id = v_event.lending_id for update;
  select * into v_event from public.lending_events as e where e.id = p_event_id for update;
  if v_event.voided_at is not null then
    if v_event.void_idempotency_key = p_idempotency_key then
      return v_event;
    end if;
    raise exception 'This entry is already removed' using errcode = 'FC005';
  end if;
  if v_lending.voided_at is not null then
    raise exception 'This entry was removed' using errcode = 'FC005';
  end if;
  if v_event.kind = 'received' and exists (
    select 1 from public.lending_events as w
    where w.lending_id = v_lending.id and w.kind = 'written_off' and w.voided_at is null
  ) then
    raise exception 'Undo "won''t get it back" first' using errcode = 'FC073';
  end if;

  perform pg_catalog.set_config('fin_creador.lending_write', 'on', true);
  update public.transactions as t
  set voided_at = pg_catalog.now(), void_reason = v_reason, void_idempotency_key = pg_catalog.gen_random_uuid()
  where t.id = v_event.transaction_id and t.voided_at is null;
  update public.lending_events as e
  set voided_at = pg_catalog.now(), void_reason = v_reason, void_idempotency_key = p_idempotency_key
  where e.id = v_event.id
  returning * into v_event;
  perform pg_catalog.set_config('fin_creador.lending_write', '', true);
  return v_event;
end;
$$;

-- Removes a lending entered by mistake: only with nothing received and no write-off. The
-- lending entry is voided (the money is back in its account), the lending marked removed and
-- its lent account archived. History stays.
create function public.remove_lending(p_lending_id uuid, p_idempotency_key uuid, p_reason text default null)
returns public.lendings
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lending public.lendings;
  v_reason text := nullif(pg_catalog.btrim(coalesce(p_reason, '')), '');
begin
  select * into v_lending from public.lendings as l where l.id = p_lending_id for update;
  if v_lending.id is null then
    raise exception 'Entry not found' using errcode = 'FC008';
  end if;
  if v_lending.voided_at is not null then
    if v_lending.void_idempotency_key = p_idempotency_key then
      return v_lending;
    end if;
    raise exception 'This entry is already removed' using errcode = 'FC005';
  end if;
  if exists (select 1 from public.lending_events as e where e.lending_id = v_lending.id and e.voided_at is null) then
    raise exception 'Remove the money received and "won''t get it back" first' using errcode = 'FC072';
  end if;

  perform pg_catalog.set_config('fin_creador.lending_write', 'on', true);
  update public.transactions as t
  set voided_at = pg_catalog.now(), void_reason = coalesce(v_reason, 'Removed'), void_idempotency_key = pg_catalog.gen_random_uuid()
  where t.id = v_lending.lend_transaction_id and t.voided_at is null;
  update public.lendings as l
  set voided_at = pg_catalog.now(), void_reason = v_reason, void_idempotency_key = p_idempotency_key
  where l.id = v_lending.id
  returning * into v_lending;
  update public.accounts as a set archived_at = pg_catalog.now() where a.id = v_lending.account_id;
  perform pg_catalog.set_config('fin_creador.lending_write', '', true);
  return v_lending;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------

-- Trigger functions: nobody calls them directly.
revoke execute on function public.accounts_lent_guard() from public, anon, authenticated;
revoke execute on function public.transactions_lent_guard() from public, anon, authenticated;
revoke execute on function public.recurring_rules_lent_guard() from public, anon, authenticated;
revoke execute on function public.lendings_guard() from public, anon, authenticated;
revoke execute on function public.lending_events_guard() from public, anon, authenticated;

-- The eight Money lent functions: signed-in people only.
revoke execute on function public.lend_money(uuid, text, bigint, uuid, date, date, text, boolean) from public, anon;
revoke execute on function public.update_lending(uuid, text, date, text) from public, anon;
revoke execute on function public.edit_lending_money(uuid, uuid, bigint, uuid, date, boolean) from public, anon;
revoke execute on function public.receive_lent_money(uuid, uuid, uuid, date, bigint) from public, anon;
revoke execute on function public.edit_lent_receipt(uuid, uuid, uuid, date, bigint) from public, anon;
revoke execute on function public.write_off_lending(uuid, uuid, date) from public, anon;
revoke execute on function public.void_lending_event(uuid, uuid, text) from public, anon;
revoke execute on function public.remove_lending(uuid, uuid, text) from public, anon;
grant execute on function public.lend_money(uuid, text, bigint, uuid, date, date, text, boolean) to authenticated;
grant execute on function public.update_lending(uuid, text, date, text) to authenticated;
grant execute on function public.edit_lending_money(uuid, uuid, bigint, uuid, date, boolean) to authenticated;
grant execute on function public.receive_lent_money(uuid, uuid, uuid, date, bigint) to authenticated;
grant execute on function public.edit_lent_receipt(uuid, uuid, uuid, date, bigint) to authenticated;
grant execute on function public.write_off_lending(uuid, uuid, date) to authenticated;
grant execute on function public.void_lending_event(uuid, uuid, text) to authenticated;
grant execute on function public.remove_lending(uuid, uuid, text) to authenticated;

revoke all on table public.lendings, public.lending_events, public.lending_progress from anon, authenticated;
grant select on table public.lending_progress to authenticated;

-- The invoker functions write with the caller's grants; the guards refuse the same writes made
-- directly. No delete grant: removal is a void.
grant select on table public.lendings to authenticated;
grant insert (account_id, person, note, currency, lend_transaction_id, expected_on, idempotency_key)
  on table public.lendings to authenticated;
grant update (person, note, expected_on, lend_transaction_id, voided_at, void_reason, void_idempotency_key)
  on table public.lendings to authenticated;

grant select on table public.lending_events to authenticated;
grant insert (lending_id, kind, transaction_id, idempotency_key) on table public.lending_events to authenticated;
grant update (transaction_id, voided_at, void_reason, void_idempotency_key) on table public.lending_events to authenticated;

alter table public.lendings enable row level security;
alter table public.lending_events enable row level security;

create policy lendings_select_own on public.lendings
  for select to authenticated using ((select auth.uid()) = user_id);
create policy lendings_insert_own on public.lendings
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy lendings_update_own on public.lendings
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy lending_events_select_own on public.lending_events
  for select to authenticated using ((select auth.uid()) = user_id);
create policy lending_events_insert_own on public.lending_events
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy lending_events_update_own on public.lending_events
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
