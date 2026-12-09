# Admin Command Centre: what powers each metric

Sprint 15a-2. Every number comes from a SECURITY DEFINER function in
`supabase/migrations/20261212120000_admin_analytics.sql` that calls `admin_assert()` first.
Counts and percentages only. A count of **people** from 1 to 4 is returned as null and shown
as "<5"; a percentage of people is hidden when its base is under 5 or its part is 1 to 4.
Counts of events (errors, entries, Roma questions, ratings, feedback messages) are exact.
Ranges: the last 7, 30 or 90 of the admin's own days, today included.

## Measured from data the app already keeps

| Metric | Data |
|---|---|
| Active people, DAU / WAU / MAU, daily active | `app_activity_days` (one row per person, platform and local day the app opened; kept 90 days) |
| Stickiness | average daily active over the last 30 days ÷ people active in those 30 days (`app_activity_days`) |
| Sign-ups per day, by method | `auth.users.created_at`, `raw_app_meta_data ->> 'provider'` (email, google, apple) |
| Sign-ups by platform | platform of the person's first `app_activity_days` row ("Not known" if none is kept) |
| Funnel: first account | an `accounts` row of kind bank, cash or other |
| Funnel: first expense within 24 h | a new `transactions` expense (`replaces_id is null`) created within 24 h of sign-up |
| Funnel / cohorts: active on day 1, 7, 30 | `app_activity_days` on the person's own sign-up day + N; a cohort cell waits until everyone in it reached day N |
| Inactive 14+ days | accounts older than 14 days with no `app_activity_days` row in the last 14 |
| Feature use (% of active people) | a new row in the range: `transactions` (expense), `upi_imports`, `budgets`, `goals`, `loans` / `credit_cards` / `borrowings`, `investments` / `fixed_deposits`, `investment_sips`, `roma_usage` (not released), `feedback` |
| Entries per day | new `transactions` rows by type (edits not counted); counts only |
| Feedback summary and inbox | `feedback` (the inbox shows messages with the sender's email, as in 15a) |
| Roma 👍 rate, reasons | `roma_feedback` (rating, reason), by when last set |
| Roma questions per day | `roma_usage` rows not released |
| Roma answer time p50 / p90 | `roma_usage` settled rows: `ended_at − created_at` (server time for the whole question) |
| Roma cost per answer | `roma_usage.cost_usd` of settled rows |
| AI spend this month vs cap | `model_spend_since()` (Roma + UPI-import categorising, as the cap counts) vs `roma_settings.monthly_budget_usd` |
| Errors | `client_errors` (platform, version, screen, code) |

## Signals added in 15a-2c (owner approved 2026-12-10)

Migration `20261212140000_admin_signals.sql`, read by `admin_signals(p_days)`.

| Metric | Signal |
|---|---|
| Funnel: finished the tour | `profiles.welcome_finished_at`, set once by `note_welcome_finished()` when the last welcome card (web) or last "How FinCreador works" page (phone) is reached |
| Account deletions per week | `account_deletions_daily (day, count)`, +1 inside `delete_my_account()`; no user id or email |
| % with app lock on | `app_activity_days.app_lock_on`, sent by the phone with the daily app-open signal |
| % with reminders on | `app_activity_days.reminders_on` (at least one reminder on and notifications allowed), same signal; no times or types |
| Roma held back / refused | `roma_usage.outcome` (answered, held_back, refused, error), stored by `roma_settle_request()` in the same call that settles the question (no separate client call) |

App lock and reminders are shares of the phones that reported them (each person's latest report in the range); web rows and older phone builds send none.


## Model ledger writes (15a-2d) and 15d

Every write to the model and web-lookup spend ledgers goes through the web server with
`MODEL_LEDGER_KEY` (server-only; `server_*` functions, migration
`20261212150000_model_ledger_key.sql`). This stays true in 15d (on-device UPI parser): the phone
parses the statement locally, but AI categorising still goes through the web server route with
`MODEL_LEDGER_KEY`, never from the phone. Local `npm run dev` reads the key from
`apps/web/.env.local` (gitignored); Vercel holds it as a Sensitive variable for Preview and
Production.
