-- Sprint 14.8b: investments "Add more". Each row of public.investments is already one purchase
-- (instrument, units, price per unit, buy date) and the app groups a person's rows by
-- instrument as one holding: total units, average cost, value and profit or loss at the
-- average cost (packages/domain groupHoldings). "Add more" adds another row for the same
-- instrument, so no new table and no data is moved: every current figure stays the same
-- (checked by supabase/upgrade-checks/20261208120000_*.sql).
--
-- The one change: a purchase can now be deleted directly, active or archived (before, only an
-- archived record could be). Still only the owner's own rows (RLS). Nothing references a
-- purchase, so deleting one changes no other data; investments stay unlinked to accounts.

drop policy investments_delete_own_archived on public.investments;

create policy investments_delete_own on public.investments
  for delete to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.investments is
  'Purchases (instrument, units, price per unit, buy date), grouped by instrument as holdings in packages/domain. Not linked to accounts.';
