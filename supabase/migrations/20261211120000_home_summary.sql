-- Home 504s (owner 2026-12-09): one read for the Loans view.
--
-- The Loans view (Home's Coming up and bell, the web Overview, Loans & Liabilities) was read
-- with about 30 requests per load (loans, cards, statements, dues, borrowings, statutory dues,
-- money lent, balances, names, one per card for "has entries"). On the free tier that burst,
-- together with the rest of Home, queued at the gateway and came back as 504s.
--
-- home_summary returns the same rows those requests returned, as one jsonb object: the same
-- columns, filters and order (ties broken by id). Nothing is worked out here: balances are
-- opening balance plus inflow minus outflow from account_balances, as before, and every figure
-- is still built by the shared TypeScript (packages/api loans/load.ts buildLoansData).
--
-- security invoker: the caller's RLS applies to every table and view read, so a person sees
-- only their own rows. Read only (stable), so the app calls it by GET and may retry it once on
-- a gateway timeout. No new tables, columns or indexes.

create function public.home_summary()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'today', public.user_local_today((select auth.uid())),
    'currency', (select p.currency from public.profiles as p where p.id = (select auth.uid())),

    -- Loans, their due items (all pages) and every live due payment.
    'loans', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at, x.id)
      from (
        select l.id, l.account_id, l.loan_type, l.type_other, l.lender, l.nickname, l.currency,
               l.sanctioned_minor, l.disbursed_minor, l.rate_bps, l.rate_kind, l.tenure_months,
               l.start_mode, l.opening_outstanding_minor, l.instalment_months, l.first_due_date,
               l.moratorium_months, l.moratorium_interest, l.capitalised_minor,
               l.emi_estimate_minor, l.emi_minor, l.tracking_started_on, l.archived_at,
               l.created_at, l.card_id
        from public.loans as l
      ) as x
    ), '[]'::jsonb),
    'loan_due_items', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.due_date, x.id)
      from (
        select d.id, d.kind, d.loan_id, d.seq, d.due_date, d.amount_due_minor, d.status,
               d.planned_on, d.planned_account_id
        from public.due_items as d
        where d.loan_id is not null
      ) as x
    ), '[]'::jsonb),
    'due_payments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id)
      from (
        select p.id, p.due_item_id, p.account_id, p.paid_on, p.principal_minor,
               p.interest_minor, p.fees_minor, p.capitalised_minor
        from public.due_payments as p
        where p.voided_at is null
      ) as x
    ), '[]'::jsonb),

    -- Every account (archived ones too) with its ledger sums: the app picks the live money
    -- accounts, works out balances and looks up names from this one list.
    'accounts', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at, x.id)
      from (
        select a.id, a.kind, a.name, a.currency, a.opening_balance_date,
               a.opening_balance_minor, a.archived_at, a.created_at,
               coalesce(b.inflow_minor, 0) as inflow_minor,
               coalesce(b.outflow_minor, 0) as outflow_minor
        from public.accounts as a
        left join public.account_balances as b on b.account_id = a.id
      ) as x
    ), '[]'::jsonb),

    -- Cards, statements, bills, borrowings and their payments.
    'cards', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at, x.id)
      from (
        select c.id, c.account_id, c.issuer, c.product, c.product_other, c.nickname, c.currency,
               c.limit_minor, c.statement_day, c.due_day, c.opening_owed_minor,
               c.tracking_started_on, c.archived_at, c.created_at
        from public.credit_cards as c
      ) as x
    ), '[]'::jsonb),
    'card_statements', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.statement_date desc, x.id)
      from (
        select s.id, s.card_id, s.statement_date, s.due_date, s.total_minor, s.minimum_minor,
               s.emi_included_minor, s.owed_at_statement_minor, s.difference_minor
        from public.card_statements as s
      ) as x
    ), '[]'::jsonb),
    'short_term_dues', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id)
      from (
        select d.id, d.kind, d.card_statement_id, d.borrowing_id, d.seq, d.due_date,
               d.amount_due_minor, d.minimum_due_minor, d.interest_minor, d.pay_from_account_id,
               d.status, d.planned_on, d.planned_account_id
        from public.due_items as d
        where d.kind in ('card_bill', 'borrowing_due')
      ) as x
    ), '[]'::jsonb),
    'card_bill_progress', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.due_item_id)
      from (select g.due_item_id, g.paid_minor from public.card_bill_progress as g) as x
    ), '[]'::jsonb),
    'borrowings', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.created_at, x.id)
      from (
        select b.id, b.account_id, b.lender, b.relationship, b.reason, b.currency,
               b.borrowed_minor, b.amount_to_return_minor, b.return_on, b.return_plan,
               b.instalment_count, b.repay_from_account_id, b.received_on,
               b.receipt_transaction_id, b.archived_at, b.created_at
        from public.borrowings as b
      ) as x
    ), '[]'::jsonb),
    'liability_payments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id)
      from (
        select p.id, p.liability_account_id, p.account_id, p.paid_on, p.principal_minor,
               p.interest_minor
        from public.liability_payments as p
        where p.voided_at is null
      ) as x
    ), '[]'::jsonb),
    -- History the database counts for deletes (voided payments included).
    'liability_payment_accounts', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('liability_account_id', p.liability_account_id) order by p.id)
      from public.liability_payments as p
    ), '[]'::jsonb),
    'due_payment_items', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('due_item_id', p.due_item_id) order by p.id)
      from public.due_payments as p
    ), '[]'::jsonb),
    'expense_categories', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.name, x.id)
      from (
        select c.id, c.name, c.system_key, c.icon
        from public.categories as c
        where c.kind = 'expense' and c.archived_at is null
      ) as x
    ), '[]'::jsonb),
    'borrowing_due_progress', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.due_item_id)
      from (
        select g.due_item_id, g.remaining_minor, g.remaining_interest_minor,
               g.remaining_principal_minor
        from public.borrowing_due_progress as g
      ) as x
    ), '[]'::jsonb),
    'borrowing_receipts', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'counter_account_id', t.counter_account_id) order by t.id)
      from public.transactions as t
      where t.id in (select b.receipt_transaction_id from public.borrowings as b where b.receipt_transaction_id is not null)
    ), '[]'::jsonb),
    -- Card accounts with at least one entry (voided ones count).
    'card_accounts_with_entries', coalesce((
      select pg_catalog.jsonb_agg(c.account_id order by c.created_at, c.id)
      from public.credit_cards as c
      where exists (select 1 from public.transactions as t where t.account_id = c.account_id)
    ), '[]'::jsonb),

    -- Statutory dues, their items and the payments that may be split (voided ones too).
    'statutory_dues', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.due_date, x.id)
      from (
        select s.id, s.due_type, s.description, s.vehicle_kind, s.issued_state, s.issued_city,
               s.currency, s.amount_minor, s.due_date, s.pay_from_account_id, s.archived_at,
               s.created_at
        from public.statutory_dues as s
      ) as x
    ), '[]'::jsonb),
    'statutory_items', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id)
      from (
        select d.id, d.statutory_due_id, d.due_date, d.amount_due_minor, d.status, d.planned_on,
               d.planned_account_id, d.pay_from_account_id
        from public.due_items as d
        where d.kind = 'statutory_due'
      ) as x
    ), '[]'::jsonb),
    'statutory_payments', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x) order by x.id)
      from (
        select p.id, p.due_item_id, p.account_id, p.paid_on, p.principal_minor,
               p.interest_minor, p.voided_at
        from public.due_payments as p
        where p.allows_parts
      ) as x
    ), '[]'::jsonb),

    -- Money lent: progress, live events and their entries.
    'lending_progress', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(g) order by g.lending_id)
      from public.lending_progress as g
    ), '[]'::jsonb),
    'lending_events', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', e.id, 'lending_id', e.lending_id, 'kind', e.kind, 'transaction_id', e.transaction_id) order by e.id)
      from public.lending_events as e
      where e.voided_at is null
    ), '[]'::jsonb),
    'lending_transactions', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', t.id, 'amount_minor', t.amount_minor, 'occurred_on', t.occurred_on, 'counter_account_id', t.counter_account_id) order by t.id)
      from public.transactions as t
      where t.id in (select e.transaction_id from public.lending_events as e where e.voided_at is null)
    ), '[]'::jsonb)
  );
$$;

comment on function public.home_summary() is
  'The rows the Loans view is built from (loans, cards, borrowings, statutory dues, money lent, account sums), in one read. Caller''s RLS applies.';

revoke execute on function public.home_summary() from public, anon;
grant execute on function public.home_summary() to authenticated;
