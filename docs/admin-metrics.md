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

## Needs a new privacy-safe signal (proposed, not added)

| Metric | Smallest signal |
|---|---|
| Finished the tour | `profiles.welcome_finished_at`: database time the person first reaches the last welcome card |
| Account deletions per week | `account_deletions_daily (day, count)`, counted on delete; no user id or email |
| % with app lock on | `app_activity_days.app_lock_on` boolean, sent with the existing app-open signal |
| % with reminders on | `app_activity_days.reminders_on` boolean, sent with the app-open signal (not the time) |
| Roma held-back answers and refusals | `roma_usage.outcome` code when a question ends: answered, held_back, tone, refusal, timeout, unavailable; no text |
