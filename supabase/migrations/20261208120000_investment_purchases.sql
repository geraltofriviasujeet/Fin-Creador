-- Sprint 14.8b: investments "Add more", buys paid from an account, and sells.
--
-- Purchases. Each row of public.investments is already one purchase (instrument, units, price
-- per unit, buy date) and the app groups a person's rows by instrument as one holding. "Add
-- more" adds another row for the same instrument. Existing rows are not changed and get no
-- transfer (account_id and transaction_id stay null): every current figure stays the same
-- (checked by supabase/upgrade-checks/20261208120000_*.sql).
--
-- Buy linked to an account (owner, 2026-12-08). A purchase may name the account it was paid
-- from (account_id; null = "Already own this (bought earlier)": no money moves). The database
-- then posts a transfer of units × price (rounded half away from zero to paise) from that
-- account to the person's Investments account: the bank balance goes down, and it is not
-- spending (a transfer is never an expense: not in category charts, budgets or Safe to spend's
-- "spent today"). Net worth doesn't change: the Investments account is not a money account (never
-- in Total available, pickers, the Income page or net worth); the holding is counted at its value.
--
-- Sells. public.investment_sales: units, price per unit (NAV for a fund), date and the account
-- the money was received in (account_id; null = "Don't add to any account"). With an account,
-- a transfer from the Investments account into it (not income). Units held = active purchases
-- − sales; at no sale date can more be sold than was bought on or before it (FC081). The
-- holding keeps the remaining units at the same average cost; realised gain or loss is
-- (sale price − average cost) × units sold, computed in packages/domain (moving average in
-- date order: buys before sells on the same day).
--
-- The Investments account (kind 'investments'): one per person, made on the first linked buy
-- or sale, named "Investments", INR, opening 0 on 1970-01-01. Its balance (money in through
-- buys, out through sells) means nothing on its own and is never shown.
--
-- Writes. Purchases and sales are inserted and updated directly (RLS, column grants). The
-- triggers below keep each row's transfer in step in the same statement: an edit of units,
-- price, date or account voids the transfer and posts a new version (replaces_id, the
-- ledger's own edit history); nothing else changes it. Deletes go through
-- delete_investment_purchase / delete_investment_sale, which void the transfer first, so a
-- client can't delete a row and leave its transfer behind. Everything on the Investments
-- account (the account, its entries, recurring items) changes only from these triggers and
-- functions (setting fin_creador.investment_write; FC082 elsewhere, e.g. from Activity).
-- Deleting the person (delete_my_account) cascades to all of it.
--
-- New error codes (mapped in packages/api/src/investments/writers.ts):
--   FC081 more units sold than held on that date (detail = units held now, scaled)
--   FC082 change this from Investments
-- Reused: FC001, FC002, FC003, FC008, FC009, FC010, FC027, FC028, FC029, FC038, FC039.

-- ---------------------------------------------------------------------------
-- Accounts: the 'investments' kind
-- ---------------------------------------------------------------------------

alter table public.accounts drop constraint accounts_kind;
alter table public.accounts add constraint accounts_kind check (
  kind in ('bank', 'cash', 'other', 'lent', 'investments') or public.is_liability_kind(kind)
);

-- Unchanged apart from the investments line (FC064 still names this constraint).
alter table public.accounts drop constraint accounts_opening_balance_sign;
alter table public.accounts add constraint accounts_opening_balance_sign check (
  kind = 'bank'
  or (public.is_liability_kind(kind) and opening_balance_minor <= 0)
  or (kind in ('cash', 'other') and opening_balance_minor >= 0)
  or (kind in ('lent', 'investments') and opening_balance_minor = 0)
);

alter table public.accounts add constraint accounts_investments_no_number check (
  kind <> 'investments' or (last4 is null and institution is null)
);

create unique index accounts_one_investments on public.accounts (user_id) where kind = 'investments';

create function public.accounts_investments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.kind = 'investments' or (tg_op = 'UPDATE' and old.kind = 'investments'))
     and not coalesce(pg_catalog.current_setting('fin_creador.investment_write', true) = 'on', false) then
    raise exception 'This changes only from Investments' using errcode = 'FC082';
  end if;
  return new;
end;
$$;

create trigger accounts_investments_guard
  before insert or update on public.accounts
  for each row execute function public.accounts_investments_guard();

create function public.transactions_investments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(pg_catalog.current_setting('fin_creador.investment_write', true) = 'on', false) then
    return new;
  end if;
  if exists (
    select 1 from public.accounts as a
    where a.kind = 'investments'
      and (a.id in (new.account_id, new.counter_account_id)
           or (tg_op = 'UPDATE' and a.id in (old.account_id, old.counter_account_id)))
  ) then
    raise exception 'Change this from Investments' using errcode = 'FC082';
  end if;
  return new;
end;
$$;

create trigger transactions_investments_guard
  before insert or update on public.transactions
  for each row execute function public.transactions_investments_guard();

create function public.recurring_rules_investments_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.accounts as a
    where a.kind = 'investments' and a.id in (new.account_id, new.counter_account_id)
  ) then
    raise exception 'Investments can''t repeat' using errcode = 'FC082';
  end if;
  return new;
end;
$$;

create trigger recurring_rules_investments_guard
  before insert or update on public.recurring_rules
  for each row execute function public.recurring_rules_investments_guard();

-- ---------------------------------------------------------------------------
-- Purchases: the account paid from and its transfer
-- ---------------------------------------------------------------------------

alter table public.investments
  add column account_id uuid,
  add column transaction_id uuid,
  add constraint investments_account_owned
    foreign key (account_id, user_id) references public.accounts (id, user_id),
  add constraint investments_transaction_owned
    foreign key (transaction_id, user_id) references public.transactions (id, user_id),
  add constraint investments_transaction_unique unique (transaction_id);

comment on column public.investments.account_id is
  'The account the purchase was paid from; null = bought earlier ("Already own this"), no transfer.';
comment on column public.investments.transaction_id is
  'The live transfer from account_id to the Investments account. Set only by the database.';

-- 14.8b: an active purchase can be deleted too, only through delete_investment_purchase.
drop policy investments_delete_own_archived on public.investments;
revoke delete on table public.investments from authenticated;
grant insert (account_id) on table public.investments to authenticated;
grant update (account_id) on table public.investments to authenticated;

comment on table public.investments is
  'Purchases (instrument, units, price per unit, buy date, optional account paid from), grouped by instrument as holdings in packages/domain.';

-- ---------------------------------------------------------------------------
-- Sales
-- ---------------------------------------------------------------------------

create table public.investment_sales (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  instrument_id   uuid not null references public.instruments (id) on delete restrict,
  units_scaled    bigint not null,
  -- Price (or NAV) per unit received, 4 decimals.
  price_scaled    bigint not null,
  sold_on         date not null,
  -- The account the money went into; null = "Don't add to any account".
  account_id      uuid,
  -- The live transfer from the Investments account into account_id. Set only by the database.
  transaction_id  uuid,
  idempotency_key uuid not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  constraint investment_sales_units_range check (units_scaled > 0 and units_scaled <= 10000000000000),
  constraint investment_sales_price_range check (price_scaled > 0 and price_scaled <= 10000000000000),
  constraint investment_sales_amount_cap check (units_scaled::numeric * price_scaled <= 10000000000000000000),
  constraint investment_sales_date_range check (sold_on >= date '1900-01-01'),
  constraint investment_sales_idempotency_unique unique (user_id, idempotency_key),
  constraint investment_sales_transaction_unique unique (transaction_id),
  constraint investment_sales_account_owned
    foreign key (account_id, user_id) references public.accounts (id, user_id),
  constraint investment_sales_transaction_owned
    foreign key (transaction_id, user_id) references public.transactions (id, user_id)
);

create index investment_sales_user_idx on public.investment_sales (user_id, instrument_id);
create index investment_sales_instrument_idx on public.investment_sales (instrument_id);

comment on table public.investment_sales is
  'Sales (instrument, units, price per unit, date, optional account received in). Held units and realised gain are computed in packages/domain.';

create function public.investment_sales_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if (new.id, new.user_id, new.instrument_id, new.idempotency_key, new.created_at)
       is distinct from (old.id, old.user_id, old.instrument_id, old.idempotency_key, old.created_at) then
      raise exception 'A sale''s instrument can''t change' using errcode = 'FC009';
    end if;
    if new.sold_on is distinct from old.sold_on and new.sold_on > public.user_local_today(new.user_id) then
      raise exception 'Date cannot be in the future' using errcode = 'FC003';
    end if;
  else
    if not exists (select 1 from public.instruments as i where i.id = new.instrument_id) then
      raise exception 'Instrument not found' using errcode = 'FC029';
    end if;
    if new.sold_on > public.user_local_today(new.user_id) then
      raise exception 'Date cannot be in the future' using errcode = 'FC003';
    end if;
    new.created_at := pg_catalog.now();
  end if;
  return new;
end;
$$;

create trigger investment_sales_validate
  before insert or update on public.investment_sales
  for each row execute function public.investment_sales_validate();

create trigger investment_sales_set_updated_at
  before update on public.investment_sales
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- The transfer of a purchase or sale (both tables). Named *_with_transfer so it runs after
-- *_validate (before-triggers fire in name order).
-- ---------------------------------------------------------------------------

create function public.investment_transfer_sync()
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
      pg_catalog.left((case when v_sale then 'Sold ' else 'Bought ' end)
        || pg_catalog.trim_scale(new.units_scaled::numeric / 10000)::text || ' ' || coalesce(v_label, 'investment'), 280),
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

create trigger investments_with_transfer
  before insert or update on public.investments
  for each row execute function public.investment_transfer_sync();

create trigger investment_sales_with_transfer
  before insert or update on public.investment_sales
  for each row execute function public.investment_transfer_sync();

-- ---------------------------------------------------------------------------
-- Never more sold than held: at each sale date, sales up to it ≤ active purchases up to it.
-- After a sale is added or changed, and after a purchase is changed or archived. (A delete of
-- a purchase is checked in delete_investment_purchase.)
-- ---------------------------------------------------------------------------

create function public.investment_units_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_held numeric;
begin
  if exists (
    select 1 from public.investment_sales as s
    where s.user_id = new.user_id and s.instrument_id = new.instrument_id
      and (select sum(s2.units_scaled) from public.investment_sales as s2
           where s2.user_id = s.user_id and s2.instrument_id = s.instrument_id and s2.sold_on <= s.sold_on)
        > (select coalesce(sum(i.units_scaled), 0) from public.investments as i
           where i.user_id = s.user_id and i.instrument_id = s.instrument_id and i.archived_at is null and i.buy_date <= s.sold_on)
  ) then
    select coalesce((select sum(i.units_scaled) from public.investments as i
                     where i.user_id = new.user_id and i.instrument_id = new.instrument_id and i.archived_at is null), 0)
         - coalesce((select sum(s.units_scaled) from public.investment_sales as s
                     where s.user_id = new.user_id and s.instrument_id = new.instrument_id), 0)
      into v_held;
    raise exception 'You can''t sell more units than you hold on that date' using errcode = 'FC081', detail = v_held::text;
  end if;
  return null;
end;
$$;

create trigger investments_units_guard
  after update on public.investments
  for each row execute function public.investment_units_guard();

create trigger investment_sales_units_guard
  after insert or update on public.investment_sales
  for each row execute function public.investment_units_guard();

-- ---------------------------------------------------------------------------
-- Deletes: void the transfer, then delete the row (the owner's own only)
-- ---------------------------------------------------------------------------

create function public.delete_investment_purchase(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.investments;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select * into v_row from public.investments as i where i.id = p_id and i.user_id = v_uid for update;
  if v_row.id is null then
    raise exception 'Entry not found' using errcode = 'FC008';
  end if;
  perform pg_catalog.set_config('fin_creador.investment_write', 'on', true);
  update public.transactions as t
  set voided_at = pg_catalog.now(), void_reason = 'Removed in Investments', void_idempotency_key = pg_catalog.gen_random_uuid()
  where t.id = v_row.transaction_id and t.voided_at is null;
  delete from public.investments as i where i.id = v_row.id;
  perform pg_catalog.set_config('fin_creador.investment_write', '', true);

  if exists (
    select 1 from public.investment_sales as s
    where s.user_id = v_uid and s.instrument_id = v_row.instrument_id
      and (select sum(s2.units_scaled) from public.investment_sales as s2
           where s2.user_id = v_uid and s2.instrument_id = s.instrument_id and s2.sold_on <= s.sold_on)
        > (select coalesce(sum(i.units_scaled), 0) from public.investments as i
           where i.user_id = v_uid and i.instrument_id = s.instrument_id and i.archived_at is null and i.buy_date <= s.sold_on)
  ) then
    raise exception 'Delete the sales of these units first' using errcode = 'FC081';
  end if;
end;
$$;

create function public.delete_investment_sale(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.investment_sales;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select * into v_row from public.investment_sales as s where s.id = p_id and s.user_id = v_uid for update;
  if v_row.id is null then
    raise exception 'Entry not found' using errcode = 'FC008';
  end if;
  perform pg_catalog.set_config('fin_creador.investment_write', 'on', true);
  update public.transactions as t
  set voided_at = pg_catalog.now(), void_reason = 'Removed in Investments', void_idempotency_key = pg_catalog.gen_random_uuid()
  where t.id = v_row.transaction_id and t.voided_at is null;
  delete from public.investment_sales as s where s.id = v_row.id;
  perform pg_catalog.set_config('fin_creador.investment_write', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------

revoke execute on function public.accounts_investments_guard() from public, anon, authenticated;
revoke execute on function public.transactions_investments_guard() from public, anon, authenticated;
revoke execute on function public.recurring_rules_investments_guard() from public, anon, authenticated;
revoke execute on function public.investment_sales_validate() from public, anon, authenticated;
revoke execute on function public.investment_transfer_sync() from public, anon, authenticated;
revoke execute on function public.investment_units_guard() from public, anon, authenticated;
revoke execute on function public.delete_investment_purchase(uuid) from public, anon;
revoke execute on function public.delete_investment_sale(uuid) from public, anon;
grant execute on function public.delete_investment_purchase(uuid) to authenticated;
grant execute on function public.delete_investment_sale(uuid) to authenticated;

revoke all on table public.investment_sales from anon, authenticated;
grant select on table public.investment_sales to authenticated;
grant insert (instrument_id, units_scaled, price_scaled, sold_on, account_id, idempotency_key)
  on table public.investment_sales to authenticated;
grant update (units_scaled, price_scaled, sold_on, account_id) on table public.investment_sales to authenticated;

alter table public.investment_sales enable row level security;

create policy investment_sales_select_own on public.investment_sales
  for select to authenticated using ((select auth.uid()) = user_id);
create policy investment_sales_insert_own on public.investment_sales
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy investment_sales_update_own on public.investment_sales
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
