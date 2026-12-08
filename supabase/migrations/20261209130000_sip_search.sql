-- 14.8c (extended): SIP fund search. Owner 2026-12-08.
--
-- 20261209120000_investment_sips.sql is applied on dev and stays as it is; this migration adds
-- what came after it. An SIP can be set up from the SIPs tab on any fund, held or not: the
-- holding appears when the first instalment is recorded. The search (search_sip_funds) covers
-- the AMFI schemes that can be bought by SIP: open-ended, not an ETF and not a fixed maturity
-- plan (closed-ended and interval schemes are left out). The daily refresh-prices run fills the
-- new instruments columns from the AMFI file (packages/domain amfiSchemeFacts); until its first
-- run after this migration they are null and the search finds nothing.
--
-- Changed: FC083 now also covers a fund the refresh marked as not for SIP
-- (investment_sips_validate is replaced; a fund not classified yet is still allowed).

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
-- SIP set-up: only a fund that can be bought by SIP (as in 20261209120000, plus sip_eligible)
-- ---------------------------------------------------------------------------

create or replace function public.investment_sips_validate()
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

-- create or replace keeps the grants of 20261209120000 (trigger only, no direct execute).
