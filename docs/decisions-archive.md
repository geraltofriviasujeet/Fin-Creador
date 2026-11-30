# FinCreador decisions archive

Decisions, step logs and sprint detail from completed sprints (up to Sprint 13d), moved out of `docs/sprint-plan.md` to keep it short. Read only the section you need.

## Sprint 1 steps

| **Step** | **Status** | **Notes** |
|----|----|----|
| **0. Environment hygiene** | Done | Fixed `.gitignore` (env files were not ignored); added `.env.example` files; moved CLAUDE.md to the repo root. |
| **1. Monorepo skeleton** | Done | npm workspaces: `apps/web` (Next.js), `apps/mobile` (Expo shell), `packages/schemas`, `packages/design-tokens`; shared TS/ESLint/Vitest config. Merged to `main` (PR #1). |
| **Design pass and app shell** | Done | Tokens, fonts, logo, primitives, web shell, styled auth and Settings screens, dev-only `/dev/design`. Visually reviewed and approved at desktop, tablet and phone widths. Merged to `main` (PR #1). |
| **2. Profiles migration, RLS and pgTAP tests** | Done | Migration applied to the dev project (fin-creador-dev). 42 pgTAP tests pass in CI. Merged to `sprint-1-foundation` and `main` (PR #2). |
| **3. Web auth wiring (Supabase)** | Done (not yet on `sprint-1-foundation`) | Email/password, Google OAuth, recovery, sign-out, protected routes and profile editing. Real round trip on the dev project passed 2026-10-22. PR #3 merged into `sprint-1-step-2-profiles` after that branch had already merged, so the auth code is not on `sprint-1-foundation` or `main` yet; it needs a follow-up PR from `sprint-1-step-2-profiles`. |
| **4. Mobile shell (auth, profile)** | Done (Android) | Expo Router shell with five tabs, native primitives, email/password and Google sign-in, sign-up with confirmation, password-reset email, Settings with profile editing through RLS, encrypted session storage. Tested 2026-10-22 on an Android phone in Expo Go 58.0.5. iPhone test pending SDK 58 support in the App Store Expo Go. Merged to `sprint-1-foundation` (PR #5). |
| **5. Tests (E2E, secret check)** | Done | 13 Playwright E2E tests (sign-up with email confirmation, unconfirmed sign-in and resend, sign-in errors, protected routes and safe `next`, profile save, password reset, sign-out) run in CI against a throwaway local Supabase with the Mailpit inbox; never against fin-creador-dev. Secret check (`scripts/check-secrets.mjs`) scans tracked files, the web client bundle and the mobile bundles, with a canary for server-only env. Google sign-in stays a manual check. All 13 E2E tests green in CI (PR #6); they found and fixed one app bug (sign-up revealed registered emails). |
| **6. CI and setup docs** | Done | CI runs lint, typecheck, unit tests, web build, mobile bundles, secret check, migrations and pgTAP, and the E2E job on every PR. `docs/setup.md` (placeholders only) and README written. All CI jobs green on PR #6. |

## Sprint 2 steps

| **Step** | **Status** | **Notes** |
|----|----|----|
| **0. Docs** | Done | Scope change recorded here; Income screens added to `docs/design-spec.md`; CLAUDE.md §5 clarified. |
| **1. Migration and pgTAP** | Done | `accounts`, `categories` (income sources), `transactions` (income only), balance view, `record_income` / `void_income`, default sources; 105 pgTAP tests green in CI (PR #9). Applied to fin-creador-dev 2026-10-22; types regenerated. |
| **2. Domain and schemas** | Done | `packages/domain`: dates and periods in the user's time zone, money parsing, balances, holdings totals, income by source (incl. voided-only), rental, trend; `packages/schemas`: account, income, source and void forms, bank list; `packages/api`: FC001–FC013 messages. Unit tests at month, year, leap-year and time-zone boundaries (PR #10). |
| **3. Web Income page** | Done | `/income`: six cards, Income sources, Where your money is with Total available; Add income, Add bank / other account, Add / Update cash, edit, archive and restore, Add source, void. Topbar "Add transaction" opens Add income. CI fixes: breakpoints, real links, form values kept after errors, restore confirmation (PRs #10–#12). |
| **4. E2E tests** | Done | 6 Playwright tests for the Income page (empty states, accounts and totals, cash update, double submit, void / archive / restore, future date and deep link, cross-user); 19 in total, green in CI with screenshots at three widths. |
| **5. Mobile** | Done | Shared loader and writers in `packages/api` (#13); mobile Income screen and add / edit screens (#14), iOS modal cards and Android full-screen modals (#15), one cash account with Update cash in hand (#16, migration 20261022190000 applied to fin-creador-dev). Tested on Android and iPhone in Expo Go 58. |
| **6. Status and PR** | Done | Status and decisions updated; PR from `sprint-1-foundation` into `main` opened for review. |

## Sprint 3 steps

Sprint 3 runs in two phases (owner, 2026-10-23). Phase 1 is a UI prototype on demo data with no database changes; Phase 2 builds the real feature. No PR into `main` until Phase 2 has removed the prototype route.

| **Step** | **Status** | **Notes** |
|----|----|----|
| **Phase 1. Web prototype** | Done (approved 2026-10-24) | `/dev/recurring` on in-memory demo data (development only; dev sign-in exception and nav preview): the /recurring page (cost tiles; Due, Needs attention, Coming in 30 days and Ended panels; Subscriptions, Memberships and Other recurring), the compact Upcoming card for Income and Transactions, Confirm through the Add dialog. `packages/domain/src/recurrence.ts` (dates, status, costs) with unit tests; 8 screenshots in `docs/design/recurring-prototype/`. |
| **Phase 2.1 Migration and pgTAP** | Done | Migration 20261024120000 applied to fin-creador-dev 2026-10-24 (the owner's `db push`); 85 pgTAP tests and the 2,239-case parity fixture green in CI on draft PR #21. |
| **Phase 2.2 Shared schemas, loaders and writers** | Done | `packages/schemas` transaction form; `packages/api/src/transactions`: context, page (opaque keyset cursor), totals, history, `saveTransaction`, `voidTransaction`; every write takes a request key. Income page and mobile void moved to `void_transaction`. |
| **Phase 2.3 Web wiring** | Done | `/recurring` page (cost tiles, Due / Needs attention / Coming in 30 days / Ended, Subscriptions / Memberships / Other recurring, archived with Restore, Undo skip); sidebar item live; compact Upcoming card on Income (income only) and Transactions (the type tab), Confirm through the Add dialog. |
| **Phase 2.4 Remove the prototype** | Done | `/dev/transactions`, its demo data and the dev-only sign-in exception removed; unit test (no exception) and E2E against the production build (redirect signed out, 404 signed in). |
| **Phase 2.5 E2E tests** | Done | 7 Playwright journeys in `e2e/transactions.spec.ts` (validation, totals and balances, edit and history, void, double submit, stale edit, search and filters, income edit, production check, cross-user), green in CI on PR #19; screenshots of the final pages only. |
| **Phase 2.5b Expense categories (web)** | Done | Settings → Categories: add, rename (and icon), archive, restore; defaults archivable, never deleted; no duplicate active names; archived categories keep their history. Shared writers in `packages/api`; E2E `e2e/categories.spec.ts` with one screenshot. |
| **Phase 2.6 Mobile** | Done | PR #22: Recurring screen (cost tiles, panels, groups, archived with Restore, Undo skip), rule and skip sheets, Confirm in the Add / Edit sheet, Overview Recurring card and an Activity link. Tested in Expo Go 2026-10-24. |
| **Phase 2.7 Status and PR** | Done | PR #22 merged into `sprint-4-recurring`, then PR #21 into `main` (2026-10-24). |

## Sprint 8a steps

Loans only (owner, 2026-10-27): see Decisions. Web first; mobile in a separate PR.

| **Step** | **Status** | **Notes** |
|----|----|----|
| **8a.1 Domain, schemas and SQL review** | Done | `packages/domain/src/loans.ts` (EMI estimate reusing `emi` from goals.ts, schedule that follows the EMI in use, moratorium interest, default split, progress) and `due-items.ts` (generic reminders, shortfall); `packages/schemas/src/loan-forms.ts` (add / edit loan, pay, will pay later, `LENDERS`); migration `20261028120000_loans.sql`. Approved 2026-10-27 with changes (see Decisions). |
| **8a.2 pgTAP and draft PR** | Done | `supabase/tests/database/loans.test.sql` (posting from bank, cash and other; idempotency; shortfall with and without "Pay anyway"; before tracking; capitalisation once and again after a void; edit / void together; FC034–FC044; direct-write refusals; archive and delete; RLS and anon; user and planned-account deletion) and the generated `loan_dates_parity.test.sql` (`npm run fixtures:loans`); writers `addLoan`, `editLoan`, `setLoanArchived`, `deleteLoan`, `payDueItem`, `editDuePayment`, `voidDuePayment`, `planDueItem`, `clearDuePlan`, `loadPaymentContext` and `loanErrorMessage` in `packages/api/src/loans`; loan accounts filtered from every account loader (`MONEY_ACCOUNT_KINDS`). Draft PR. |
| **8a.3 Dev db push** | Done | Owner pushed to dev 2026-10-27; `npm run db:types` replaced the hand-written entries (generated relationships and `transactions.due_payment_id`). Prod not pushed. |
| **8a.4 Web Loans page** | Done | Draft PR: `/loans-liabilities` (`components/loans/*`), loader and view `packages/api/src/loans/{load,view}.ts`, bell (`components/shell/bell.tsx`, streamed from the app layout), Overview Due soon card, nav tab, E2E `e2e/loans.spec.ts`. Plan: Add loan flow, EMI cards with schedule, pay / will pay later, the shortfall warning with "Pay anyway" (also ahead of time on the EMI card), bell and Overview "Due soon". Helper text for an ongoing loan whose interest was added to the balance: enter the current outstanding as the amount taken. For a capitalised moratorium: "Interest added when EMIs start (estimate X)". Navigation (owner, 2026-10-27): a new tab "Loans & Liabilities" after Investments, route `/loans-liabilities`, the same page title and heading; on narrow screens the nav may show the short label "Liabilities" (nav only), kept compact and reachable (More menu if needed). Page: "Due soon" card and "Add loan" at the top; loan list (lender, type, outstanding, next EMI date and amount, badge Paid / Due / Overdue); archived loans in a collapsed section; empty state "No loans yet" with Add loan. Layout (owner, 2026-10-27): Due soon at the top, then three boxes: "Long-term liabilities" (loans, Add loan, "No loans yet" inside), "Short-term & operational liabilities" (8b) and "Statutory & legal liabilities" (8d), the last two as "Coming next" until built (no new tab). Nav test updated. At most 8 screenshots from CI. |
| **8a.5 Wrap-up and prod** | Done (prod pending, owner) | QA (fincreador-qa role): `supabase/tests/database/loans_qa.test.sql` (84 assertions: posting split, Total available by hand, direct writes, RLS and anon, retries, void / edit together, delete rules, month-end and moratorium dates, capitalised interest once, shortfall boundaries) and `packages/api/src/loans/qa.test.ts`; no application bugs. Amount inputs show digit grouping (`minorToGroupedInputString`, `regroupAmountInput` in packages/domain). Prod steps in `docs/deployment.md` 4c; next is 8b, then 8c and 8d. |

## Sprint 7 steps

Tracker, not trading (owner, 2026-10-27): see Decisions. Web only; mobile in the backlog.

| **Step** | **Status** | **Notes** |
|----|----|----|
| **7.1 Data spike** | Done | `packages/domain/src/market-files.ts` parsers (AMFI `NAVAll.txt`, BSE bhavcopy UDiFF and legacy) with tiny inline fixtures. 26 Oct files: AMFI 14,413 schemes (8,731 on the latest date, 241 NAV 0 / missing, 167 without a usable ISIN, 5 shared ISINs); BSE 5,170 rows (traded securities only; no corporate-action flags). `pg_cron` 1.6.4 available on dev (Free), not installed. |
| **7.2 Domain and SQL review** | Done | Profit / loss in `packages/domain` (4-decimal scaled units and prices, BigInt, one rounding to minor units half away from zero, basis points); migration for `instruments` (shared, client read-only) and `investments` (per user, RLS, column grants, delete only when archived), `search_instruments` (strpos); FC027–FC029; instruments guard trigger (older price date keeps the price, null ISIN keeps the ISIN, source / code / kind fixed). SQL approved 2026-10-27; `supabase/tests/database/investments.test.sql` (71 tests); `saveHolding` writer with double-submit handling. |
| **7.3 Refresh function and schedule** | Done (dev) | Edge Function (service role only in Supabase secrets) loads AMFI and BSE into `instruments` (`last_price`, `price_date`); `pg_cron` schedule after market close; no price history. Every row is validated with the domain parser first; invalid rows are skipped and counted in the log (one bad row would fail a whole batch). Built: `supabase/functions/refresh-prices` (the secret header is the only gate; `verify_jwt = false`), migration `20261027180000_price_refresh.sql` (run log, `pg_cron` + `pg_net`, job `refresh-prices-daily`), pgTAP `price_refresh.test.sql`; dev deploy steps in `docs/deployment.md` 4a. |
| **7.4 Web Investments page** | Done (dev, PR #32) | Built: `/investments` (sidebar link live) with a summary strip (invested, current value, profit or loss with sign, arrow and percent; "Prices as of"; tracking-only note), holdings grouped per instrument (kind chip, total units, weighted average buy price, last price with BSE close / NAV date, value, profit or loss), expandable records with Edit / Archive, tabs (All, Shares, Mutual funds, ETFs, Fixed deposits; `?tab=`) with their own summary and a by-category table on All, badges "Old price" (over 7 days), "Stale, over 30 days" and "Identifier changed, check your units", an archived view with Restore / Delete permanently; Add holding dialog (search via `search_instruments`, then units, buy price, buy date with a live preview); Overview card "Not included in Total available". Writers `setHoldingArchived` / `deleteHolding`, `loadInvestmentsData`, `buildInvestmentsView`, `searchInstruments` (packages/api) with unit tests. E2E `investments.spec.ts` on fictional instruments seeded only in the CI database (`e2e/fixtures/instruments.sql`). Fixed deposits: migration `20261027200000` (pgTAP `fixed_deposits.test.sql`), writers `saveFixedDeposit` / `setFixedDepositArchived` / `deleteFixedDeposit`, the Fixed deposits tab and Add fixed deposit dialog, E2E `fixed-deposits.spec.ts`. |
| **7.5 Wrap-up and prod rollout** | Done | Docs updated (this plan, `docs/next-session.md`, `docs/deployment.md` 4b). After the owner merges PR #32: prod backup, the three Sprint 7 migrations from a clean `main`, the refresh function with its own prod secret and Vault entries, one manual run and the run-log check (`docs/deployment.md` 4a–4b), then the live site check. Screenshots in `docs/design/investments/`. Done 2026-10-27: prod backup, the three migrations, the prod function with its own secret and Vault entries, first manual run ok, live check passed. |

## Sprint 6 steps

No demo-data prototype (owner, 2026-10-26). Web only; at most 8 screenshots for the owner's review.

| **Step** | **Status** | **Notes** |
|----|----|----|
| **6.1 Domain and schemas** | Done | `packages/domain/src/goals.ts`: EMI and total interest (integer/BigInt only), percent of an amount, monthly saving, cost-line sum, upfront amount per type, budget per month, 80% / 100% warnings; tests against independently computed values. `packages/schemas/src/goal-forms.ts`: guided form per type, stored-details check, budget form. |
| **6.2 Navigation** | Done | "Budgets" renamed to "Goals" (`/goals`) in its place after Transactions; the old last "Goals" item removed (web and mobile); `design-spec.md` updated. |
| **6.3 Migration and pgTAP** | Done | `20261026180000_goals_and_budgets.sql` (SQL approved with edits), `supabase/tests/database/goals_budgets.test.sql` (50 tests, green in CI on draft PR #30); applied to fin-creador-dev 2026-10-26 (owner's db push); generated types match. Prod: only from `main` after a backup. |
| **6.4 Writers** | Done | `packages/api/src/goals`: `saveGoal` (target always recomputed; a repeated request key returns the existing goal), `setGoalSaved`, `setGoalArchived`, `setCategoryBudget`; loader and `buildGoalsView` (budgets compared only in the profile currency, else "Set your budget again"); FC024–FC026 messages. |
| **6.5 Web Goals page and Overview** | Done | `/goals`: Planned expenses (guided form per type with live figures, "Amount to save upfront", EMI and rounding note, disabled "AI insights: coming soon" card, saved amount, archive and restore) and Monthly budgets (donut, per-category progress, Near limit / Over budget). Overview: Monthly budget and Your goals cards on real data; Goals nav item live. |
| **6.6 E2E, screenshots, PR** | Done | `e2e/goals.spec.ts` (6 journeys incl. permanent delete, cross-user, 720px-high dialog fit, card overflow); 5 screenshots in `docs/design/goals/`; draft PR #30 green. |
| **6.7 Density pass and follow-ups** | Done | Web density (14px root, denser type scale, 36px controls, 232px sidebar, 56px top bar); Wheeler type (`vehicle`: bike, car, HMV) with make and model suggestions; state and country lists for trips, city suggestions; permanent delete of archived goals; `docs/quarterly-list-refresh.md`. Migrations 20261026200000 and 20261026210000 applied to dev. |

## Sprint 5 steps

No demo-data prototype (owner, 2026-10-26): built on real data with real loading, empty, error and success states; budget and goals stay "Coming soon". Web only.

| **Step** | **Status** | **Notes** |
|----|----|----|
| **5.1 Deployment guide** | Done | `docs/deployment.md`: separate production Supabase project, Vercel env vars (public URL and publishable key only), redirects, weekly backups, upgrade checklist. |
| **5.2 Domain** | Done | `packages/domain/src/dashboard.ts`: Monday weeks, periods, comparisons over the same elapsed days, change in basis points, buckets, top 5 categories; unit tests. |
| **5.3 Migration and pgTAP** | Done | `20261026120000_dashboard_breakdown.sql` (one read-only function), `supabase/tests/database/dashboard.test.sql` (24 tests), green in CI on draft PR #25; applied to fin-creador-dev 2026-10-26 (owner's db push); types regenerated. |
| **5.4 Loader and web Overview** | Done | `packages/api/src/dashboard` (URL period, breakdown loader, Transactions links); Overview: cards with comparisons, spending and income-vs-expenses SVG charts with table alternatives and partial-month labels, top categories, recent transactions, the Recurring card (backlog item done); budget and goals "Coming soon". |
| **5.5 E2E, screenshots, PR** | Done (PR #25 merged) | `e2e/overview.spec.ts` green in CI on draft PR #25; screenshots in `docs/design/dashboard/`. Next: owner's screenshot review, then the first Vercel deploy (`docs/deployment.md`). |
| **5.6 Chart types** | Done (PR #26 merged) | Spending overview and Income vs expenses: Bar or Line; Spending by category: Bars or Pie (donut). Choice kept in the URL (`spending`, `flow`, `categories`), carried across periods and the custom range. |
| **5.7 First production deploy** | Done | PR #27 (test files and `e2e` out of the Next build type check), PR #28 (a `?code` that lands on `/` is forwarded to `/auth/callback`; one callback URL helper). Production Supabase project has every migration; deploy, email auth and Google sign-in checked on the deployed domain 2026-10-26. |

## Sprint 4 steps

Same two phases as Sprint 3 (owner, 2026-10-23): Phase 1 is a prototype on demo data with no database changes; Phase 2 builds the real feature (web first, mobile in its own PR).

| **Step** | **Status** | **Notes** |
|----|----|----|
| **Phase 1. Web prototype** | Done (owner review pending) | `/dev/recurring` on in-memory demo data (development only; dev sign-in exception in `lib/auth/routes.ts`), shared `components/recurring/upcoming.tsx`, `packages/domain/src/recurrence.ts` with unit tests, 8 screenshots in `docs/design/recurring-prototype/`. |
| **Phase 2.1 Migration and pgTAP** | Done | Migration 20261024120000 applied to fin-creador-dev 2026-10-24 (the owner's `db push`); 85 pgTAP tests and the 2,239-case parity fixture green in CI on draft PR #21. |
| **Phase 2.2 Shared loaders and writers** | Done | `packages/schemas` rule, confirm and skip forms; `packages/api/src/recurring`: loader, `buildRecurringView` (panels, groups by key, cost tiles), writers with request keys; FC018–FC023 messages; types regenerated. |
| **Phase 2.3 Web wiring** | Done | `/recurring` page (cost tiles, Due / Needs attention / Coming in 30 days / Ended, Subscriptions / Memberships / Other recurring, archived with Restore, Undo skip); sidebar item live; compact Upcoming card on Income (income only) and Transactions (the type tab), Confirm through the Add dialog. |
| **Phase 2.4 Remove the prototype** | Done | `/dev/recurring`, its demo data, the nav preview and the dev sign-in exception removed; unit test and E2E (redirect signed out, 404 signed in). |
| **Phase 2.5 E2E tests** | Done | Green in CI on draft PR #21. `e2e/recurring.spec.ts`: due and confirm with a changed amount, cost tiles, skip and undo, archive and restore, needs attention and fix, double confirm, income-only card, cross-user, production check. |
| **Phase 2.6 Mobile** | Not started | Separate PR. |
| **Phase 2.7 Status and PR** | Not started | |

## Decisions (before Sprint 13)

| **Date** | **Decision** | **Reason / consequence** |
|----|----|----|
| **2026-10-21** | UI follows the Figma Make design, adopted as `docs/design-spec.md`: dark forest green with a lime accent. This replaces the emerald brand color. | One visual source of truth for web and mobile. Text colors that failed WCAG AA were darkened; input borders darkened to 3:1; minimum text 12px. |
| **2026-10-22** | Database and RLS tests run in GitHub Actions, not on the development Mac. Do not start Docker or local Supabase there; check free disk before any large download. | A local Supabase start filled the Mac's disk. CI uses a throwaway database and never touches the hosted project. |
| **2026-10-22** | Web hosting is Vercel Hobby. | Hobby is for non-commercial use only: upgrade to Pro (or move hosting) before any paid or commercial launch. |
| **2026-10-22** | ~~Wordmark is written "FinCreador" with a capital F and C (Figma used lowercase "fincreador").~~ Superseded below. | Brand name reads correctly; applied everywhere through the single Wordmark component. |
| **2026-10-22** | Scheduled jobs and reminders use Supabase scheduling (`pg_cron` and Edge Functions), not Vercel Cron. | Vercel Hobby cron runs at most once a day with up to an hour of drift — not enough for a 10 PM reminder in each user's time zone. |
| **2026-10-22** | Mobile uses Expo Router (`apps/mobile/src/app`), with protected `(auth)` and `(app)` groups and five bottom tabs matching the web tab bar. | Expo's recommended navigation; route guards keep signed-out users out of the app screens. |
| **2026-10-22** | The mobile session is stored in AsyncStorage, encrypted with AES-256-GCM (`expo-crypto`); the key lives in the Keychain / Android Keystore (`expo-secure-store`, after first unlock, this device only). | The secure store cannot hold a whole session; this keeps tokens encrypted at rest. A session that can't be decrypted is dropped and the user signs in again. |
| **2026-10-22** | Email links from the mobile app (sign-up confirmation, password reset) open the web app. Google sign-in on mobile uses the system auth browser with PKCE and returns to the app. | Deep-linking email links into the app needs real app builds (Sprint 12). Expo Go needs `exp://**` in the Supabase redirect allow list; builds use `fincreador://auth/callback`. |
| **2026-10-22** | Country, currency and time-zone lists (with English names) are generated into `packages/schemas/src/region-data.ts` and used by web and mobile. | Hermes (mobile) lacks `Intl.supportedValuesOf` and `Intl.DisplayNames`; one static list means both clients offer the same choices. |
| **2026-10-22** | Auth error messages, the publishable-key guard and profile column mapping live in `packages/api`, shared by web and mobile. | One set of messages and rules; the clients cannot drift apart. |
| **2026-10-22** | Google sign-in in Expo Go is tested with `npm run dev:mobile:google`, which serves Expo under an sslip.io hostname (e.g. `192-168-1-6.sslip.io`). | Supabase refuses OAuth redirects to bare IP addresses even when allow-listed, and the ngrok tunnel was unreliable. App builds use `fincreador://auth/callback`, which Supabase already accepts. |
| **2026-10-22** | The mobile app supplies `crypto.getRandomValues` and `crypto.subtle.digest` from `expo-crypto` before Supabase loads. | Hermes has no WebCrypto, so supabase-js was falling back to `Math.random()` and a "plain" PKCE challenge. |
| **2026-10-22** | Web E2E tests run only in CI, against a throwaway Supabase started on the runner, with emails read from its Mailpit inbox. A global setup refuses to run against anything but a local Supabase. | No test users in fin-creador-dev and no service-role key needed. `supabase/config.toml` mirrors the hosted auth settings (confirmation on, password minimum 8, same token-hash email templates) and has higher local rate limits; it is not pushed to the hosted project. |
| **2026-10-22** | The secret check scans a plain-JS export of the mobile app, not the Hermes bytecode. | Bytecode stores strings back to back, so harmless prefixes merge with neighbouring strings and look like keys. |
| **2026-10-22** | Sign-up answers "Check your email…" for an email that already has an account, exactly as for a new one (web and mobile, shared `isExistingAccountError`). | Found by the E2E tests: Supabase returns `user_already_exists` for confirmed accounts and the app showed "Something went wrong", which revealed that the email was registered. |
| **2026-10-22** | Sprint 2 covers accounts and the full Income page from `docs/design/Income*.png`. Moved in from Sprint 3: income entry, the transactions table (designed for income, expense and transfer; only income enabled) and safe void. Moved in from Sprint 4: income sources and the Income page. Sprint 3 keeps expenses, transfers, editing and history, search and filters; Sprint 4 keeps recurring rules and mark received/paid. | Owner's scope decision; the Income page is the first screen that needs accounts, so both ship together. There is no separate Accounts page. |
| **2026-10-22** | An income source is an income category (`categories` with `kind = income`): a type (salary, rent, freelance, business, interest, other) and an optional default account. Sources hold no balance; money lives only in accounts, and cash and other holdings are accounts. | Avoids two overlapping concepts and double counting (CLAUDE.md §5). |
| **2026-10-22** | Total available = sum of active accounts' balances in the profile currency. Accounts in other currencies are listed but not totalled (no conversion). Account balance = opening balance + posted inflows − posted outflows, counting entries on or after the opening balance's "as of" date (the balance at the start of that day). Voided entries never count. | Exact, explainable totals; income dated before the as-of date still counts as period income but is already inside the opening figure. |
| **2026-10-22** | Opening balance may be negative for bank accounts only; cash and other accounts must be zero or more until Sprint 8 (liabilities). ~~Multiple cash accounts are allowed; the Cash in hand card sums them and the first "Add cash" pre-fills "Cash in hand".~~ Superseded by "one cash account" below. | Overdrawn current accounts exist; negative cash does not. |
| **2026-10-22** | Add income has a single "Received into" account (banks, cash, other); no separate payment-method field. | The account already records where the money landed. |
| **2026-10-22** | A mistaken income entry is voided, never deleted or edited (editing is Sprint 3). Voiding is one-way and enforced in the database. Creating income is idempotent (client key, unique per user). | Auditable history and no double posting. |
| **2026-10-22** | An account's currency and opening-balance date are locked once it has entries (error codes FC004, FC011); the opening amount can still be corrected. The as-of date is only re-checked against "today" when it is set or changed, so editing and archiving keep working after a time-zone change. | The as-of date decides which entries count toward the balance; moving it later would silently re-classify existing income. |
| **2026-10-22** | Income entries cascade from their account and source (`ON DELETE CASCADE`), and a source's default account is cleared (`SET NULL`), only so that deleting a whole user works. Accounts and sources must never be deleted directly, only archived; account deletion (Sprint 14) goes through deleting the user. | Keeps the ledger intact: no client can delete an account or source, and deleting a user removes all of their data in any cascade order. |
| **2026-10-22** | Default income sources (Salary, Freelance, Rental income, Business, Interest & dividends, Other income) are created for every user by a separate function that can never block sign-up, with a backfill and a lazy fallback on first use. The Income sources panel lists only sources with income this year or added by the user. | Ready-to-use categories without showing rows of ₹0. |
| **2026-10-22** | "This month" and "this year" use the calendar in the user's time zone. The Rental income card sums all rent-type sources. "Linked account" on a source is the account that actually received its income this year ("Multiple accounts" if several), else its default account. | Matches the Figma; financial year is a backlog setting. |
| **2026-10-22** | ~~Wordmark is lowercase "fincreador" as in the Figma ("fin" white, "creador" lime on dark; both ink on light). Screen readers hear "Fin Creador"; titles, emails and body text keep "Fin Creador".~~ Superseded on 2026-10-26 below. | Owner's decision; reverses the earlier "FinCreador". Lime stays off light backgrounds (contrast). |
| **2026-10-22** | Income loading and writes live in `packages/api` (`loadIncomeData`, `saveAccount`, `setAccountArchived`, `saveSource`, `recordIncome`, `voidIncome`) and take the signed-in user's Supabase client (RLS applies, never a service-role key). The web's server actions are thin wrappers; the mobile app calls the same functions. "Today" comes from the database (`user_local_today`) on both clients and drives the month and year; if it can't be read, nothing is saved (no device-clock fallback). | One code path for validation, writes and error messages on web and mobile. |
| **2026-10-22** | Mobile add and edit screens open as the standard iOS modal card (slides up, swipe down to dismiss) and as full-screen modals on Android, set in one place in `apps/mobile/src/app/(app)/_layout.tsx`. Dates use the native picker (`onValueChange`), capped at today from the database. | Native form sheets were tried first but rendered empty on both platforms in device tests (their `flex: 1` content got no height). Tested on Android and iPhone in Expo Go 58 on 2026-10-22. |
| **2026-10-22** | One active cash account per person ("Cash in hand"), enforced in the database (trigger, FC012; a trigger rather than a unique index so existing duplicates don't block the migration). "Add cash" asks only for the amount held now; afterwards "Update cash in hand" (`set_cash_on_hand`) sets the cash held now by moving the as-of date to today and setting the opening amount, without changing any income entry. Cash received as income is recorded as income into Cash in hand; ATM withdrawals become transfers (Sprint 3). Same on web and mobile. | Owner's choice (option A) after a second "Cash in hand 2" appeared. Telling the app how much cash you have is a correction, not income (CLAUDE.md §5). |
| **2026-10-23** | Sprint 3 rules (owner): expense categories are user-editable (12 defaults; add, rename, archive), separate from income sources (both are rows in `categories`, by kind). Payment mode is an optional label (UPI, Debit card, Net banking, Cheque) on expenses from a bank account; the account moves the money. Credit cards wait for Sprint 8. An expense may take cash or other accounts below zero (the app warns) and bank accounts may go negative. Entries carry a date only, no time of day. | Approved after the Phase 1 prototype. |
| **2026-10-23** | A transfer is one ledger row (`account_id` = from, `counter_account_id` = to), never income or expense; voiding it restores both accounts. Both accounts must be active and in the same currency. | One row keeps a transfer atomic and impossible to half-void. |
| **2026-10-23** | Editing voids the old version and inserts the new one, linked by `replaces_id`, in one database transaction. Type cannot change; a stale edit (the version was already voided or replaced) is refused. Every write (income, expense, transfer, edit, void) takes an idempotency key, so a retry saves once. | Ledger rows stay immutable; history is exact. |
| **2026-10-23** | Transaction search and lists run through parameterised database functions (never client-built filter strings), with keyset paging, not offset. Search matches note, category and account names (literal text, any case) or an exact amount. | No injection through PostgREST filter syntax; stable paging while entries are added. |
| **2026-10-23** | Type shapes are enforced by CHECKs (`transactions_shape`, `transactions_payment_mode`, `account_id NOT NULL`); triggers add the FC codes. Editing a plainly voided entry is FC005; FC014 only when another edit replaced it. | Owner review of the Phase 2 SQL; one pgTAP test per violation. |
| **2026-10-23** | The list cursor is opaque and keeps `created_at` as the raw database string (microseconds), never a JS Date. | A Date cuts to milliseconds, so keyset paging would repeat or skip rows. |
| **2026-10-23** | `void_income` is dropped (migration 20261023180000) in the same PR that moves web and mobile to `void_transaction`; `record_income` stays for the Income page. | Owner decision B; one void path with a request key. |
| **2026-10-23** | Income entries are edited from the Income page by opening `/transactions?edit=<id>` (and `?history=<id>`), the same dialog as every other entry; the Income page hides versions an edit replaced. | One edit form and one set of rules on web. |
| **2026-10-23** | Expense categories are managed on web only, in a "Categories" section on Settings, following the Income sources pattern: add, rename, archive, restore. Defaults can be archived, never deleted; no duplicate active names; archived categories keep their history. Mobile category management is in the backlog. | Owner decision after Phase 2.5. |
| **2026-10-23** | On mobile one Add / Edit transaction sheet (Expense, Income, Transfer) replaces the Add income sheet; the header + opens it on Expense, the Income screen on Income. Entry text, filters and the balance preview live in `packages/api` and are used by web and mobile. | One form and one set of rules per platform; no duplicated money logic (CLAUDE.md §4–5). |
| **2026-10-23** | Sprint 4 recurring rules (owner): (A) a rule creates due items you confirm; nothing posts by itself. (B) Weekly, monthly, quarterly and yearly, always anchored to the original day; a day 29–31 falls on the month's last day in shorter months. (C) A fixed amount, editable when confirming. (D) Income, expense and transfer. | Explicit control over every posted entry; no surprise balances. |
| **2026-10-23** | (E) Only the latest missed occurrence shows as due; Skip covers an entry already added by hand. (F) One occurrence can be skipped; editing a rule changes future occurrences only; posted entries never change. (G) A rule ends with an end date or by archiving; no pause. | Keeps the Upcoming list short and history immutable. |
| **2026-10-23** | (H) One shared Upcoming component on the Income and Transactions pages, filtered by type. (I) Due items are computed from the rules (no cron); the date logic lives in `packages/domain` with unit tests; the database checks the date is within start..min(end, today) and that a rule and date post at most once among non-voided entries. (J) Prototype on demo data first, at most 8 screenshots. | One calculation for web and mobile; the database is the final guard against double posting. |
| **2026-10-23** | (K) Voiding a posted occurrence makes it due again (the once-only rule counts non-voided entries). (L) A rule whose account or category is archived shows "Needs attention" and must be fixed before it can post. | Mistakes stay correctable; nothing posts into an archived account or category. |
| **2026-10-23** | Sprint 4 prototype feedback (owner): 14 default expense categories, adding "Membership" and "Subscription" with a stable internal key the user can't edit (grouping follows the key, so a rename doesn't break it). The recurring form lists every expense category. Recurring management is its own page, `/recurring` (sidebar item between Income and Transactions, as in the Figma nav); the Upcoming card on Income and Transactions stays compact and links to it. | Subscriptions and memberships are the common recurring costs; one place to manage rules. |
| **2026-10-23** | `/recurring` has four panels, each with a count, its own list and empty state: Due, Needs attention, Coming in 30 days, Ended. Then group panels: Subscriptions and Memberships (by category key) and Other recurring. Three cost tiles: Subscriptions, Memberships, Total recurring cost, from active expense rules only (not income, transfers, ended or archived), in integer minor units: yearly = amount × occurrences a year (weekly 52, monthly 12, quarterly 4, yearly 1), monthly = yearly / 12 rounded half up, labelled "estimated from default amounts"; each currency shown separately, never summed. The math is in `packages/domain` with unit tests. | Exact, explainable figures; no conversion without rates. |
| **2026-10-23** | Recurring rules answers: Upcoming window 30 days. Type, frequency and start date are fixed after creation (end the rule and add a new one to change them). Confirming opens the normal Add dialog pre-filled: amount, entry date (not in the future), account and note editable; category fixed; a rule + occurrence date can't post twice. Archived rules can be restored. A skip can be undone only while it is still the rule's latest handled occurrence. Mobile Recurring is a separate PR (its own screen, from the Overview card and Activity). | Owner's answers to the first prototype's questions. |
| **2026-10-24** | Prototype approved (owner). Confirming uses the entered date for the entry; the once-only check uses the rule's occurrence date. Rules that need attention count in the cost tiles. Ended rules show only in the Ended panel (not in the group panels or tiles). Restoring a rule makes only its latest occurrence due. Zero tiles show for the profile currency; empty tiles for other currencies are hidden. | Answers to the second prototype's questions. |
| **2026-10-24** | Recurring SQL review (owner): a matching archived "Subscription" / "Membership" takes the key too and stays archived (an active one is preferred); occurrence dates are computed on `timestamp` so the session time zone never matters; a rule with linked entries can't be deleted (`ON DELETE NO ACTION`). A parity fixture generated from `packages/domain/src/recurrence.ts` (`npm run fixtures:recurrence`) is checked by the unit tests and by pgTAP. A posted occurrence is two columns on `transactions` (rule and occurrence date), so "once among non-voided entries" is one partial unique index. | Same answer in TypeScript and SQL; no orphaned entries. |
| **2026-10-24** | Voiding an entry confirmed from a recurring item is done on the Transactions page like any entry; the occurrence then shows as due again. The Recurring page has no "Void last" button (the prototype had one). | One place to void; no second void path. |
| **2026-10-26** | The product name is written "FinCreador" (capital F and C, one word) wherever people read it: UI text, page titles, emails, the mobile app name, docs, comments and screen-reader text. Wordmark "Fin" + "Creador": on dark, Fin white and Creador lime; on light, both ink. Technical identifiers (package names, repo and folders, the `fincreador://` scheme, bundle ids, env vars, URLs, the Supabase project name) are unchanged. | Owner's decision; supersedes the lowercase wordmark of 2026-10-22. |
| **2026-10-26** | Hosting (owner): MVP runs on Vercel Hobby and Supabase Free, for my own use and invited testers only: no payments, no paying customers, no public commercial launch (Vercel Hobby is non-commercial personal use only). Upgrade to Vercel Pro and Supabase Pro only when the product is complete and QA is passed, and before any commercial use. Free-tier limits: Supabase Free has no automatic backups or point-in-time recovery, pauses after 1 week of inactivity, 500 MB per project, 2 active projects. Until the upgrade, take a manual backup of the MVP database weekly and before every migration. | Stays within the free tiers' terms until a commercial launch; manual backups cover the missing automatic backups. |
| **2026-10-26** | Sprint 5 dashboard (owner): periods Week (Monday to Sunday), Month, Year and Custom (no Day). Each compares the days so far with the same elapsed days of the previous period ("vs same days last month"); a custom range with the same number of days just before it. Changes in integer basis points; "—" when the previous value is 0; savings rate "—" when income is 0. Totals in the profile currency only (total balance = active accounts' balances); other currencies get a one-line note, never summed. Totals come from `transaction_summary`; chart and category breakdowns from one read-only, security-invoker function `dashboard_breakdown` on `transactions_matching` (by day up to 62 days, else by month). Category chart: top 5 plus "Everything else"; archived categories keep their history. Charts are plain SVG with the tokens, 12px minimum text, not colour alone, each with a text or table alternative. Recent transactions: the last 5 from `list_transactions`, any period. | Aggregating in the database avoids paging a year of entries on every load (and over mobile networks); one source for totals keeps the dashboard equal to the Transactions page. |
| **2026-10-26** | Web UI density (owner): 14px root on web (rem sizes 12.5% smaller), web type scale 12/13/14/16/18/22/28/32/38px (never below 12), radii 8/12/16, controls 36px (primary 40px), sidebar 232px, top bar 56px. Shared tokens keep their sizes for mobile, except the web-only shell sizes. Dialogs with many fields keep a sticky footer and scroll inside; the Trip form fits a 720px-high window. | A calmer, more compact app; 12px minimum text kept. |
| **2026-10-26** | Dashboard chart types (owner): Bar or Line for charts over time (Spending overview, Income vs expenses); Bars or Pie for Spending by category. No pie over time (one slice per day or month hides the trend). The choice lives in the URL only (no profile setting, no migration); defaults are bar charts and bars. Pie slices follow the legend order, which gives name, amount and share; two lines differ by dash as well as colour. | Each type only where it reads correctly; nothing to store. |
| **2026-10-26** | Sprint 6 goals and budgets (owner): one Goals page and route (`/goals`) with Planned expenses and Monthly budgets. A goal's saved amount is entered by the person, not linked to accounts. Planned-expense types Trip, Wheeler (stored `vehicle`: bike, car or HMV; renamed from `car` in migration 20261026200000), House, Furniture, Electronics, Mobile, Other with short guided forms; trip places from complete lists (Indian states and UTs, countries other than India); city, vehicle make and model from suggestion lists that accept any typed value (names only, no prices); answers stored as versioned JSON (`details`, object only, size capped in the database; shape per type in `packages/schemas`). The app does exact arithmetic only (no price data, no estimates): money in minor units, interest in basis points, tenure in months, one rounding rule (exact, then half away from zero once). The target is the "Amount to save upfront" derived from the answers (trip: cost lines; vehicle: cash price + extras, or down payment + extras, or extras on a full loan; house: as car without extras; items: price in cash, 0 on EMI), entered only for Other; every write recomputes it. Monthly saving: what is left ÷ months from this month to the target month, both counted; no target date assumes 12 months (shown); a past target month needs everything now. Budgets: one amount per expense category from a month onward (latest row at or before the month applies, 0 ends it), only this month or later; warnings at 80% and 100% inside the app on the page and the Overview. Currency: goals keep their creation currency; budget rows take the profile currency on every write; clients show only rows in the profile currency. An archived goal can be deleted permanently after a confirmation (migration 20261026210000: delete grant and an owner-and-archived RLS policy); no other table gets client delete. Each goal shows a disabled "AI insights: coming soon" card (the AI API comes in its own sprint). Web only; mobile in the backlog. | Exact, explainable figures from the person's own numbers; past months keep their budgets; structured answers let later insights read them safely. |
| **2026-10-26** | First production deploy (Vercel Hobby, Supabase Free) works, including Google sign-in. Vercel `NEXT_PUBLIC_*` variables are added with type **Config**, not Secret. The production Supabase redirect allow list uses the pattern `https://<your-app>.vercel.app/auth/callback**`, because the app adds a query string (`next`) to the callback URL. Every new migration goes to both dev and prod; prod only from a clean `main` checkout, after a manual backup. No real project refs or URLs in the repository. | `NEXT_PUBLIC_*` values are public and bundled into the browser anyway; an exact callback entry without `**` rejects the redirect. Dev and prod must never drift in schema. |
| **2026-10-27** | Sprint 7 investments (owner): a holdings tracker, not trading: no buy/sell transactions or ledger. A record is an instrument (BSE share or AMFI mutual fund), units, buy price per unit and buy date; several records per instrument, grouped in the UI. The only calculation is profit / loss (units × latest price − units × buy price) in rupees and basis points. Archive / restore / permanent delete only when archived, like goals. INR only; not linked to accounts or Total available. Shared `instruments` table (latest price and date only, written by the service role); no price history; no split / bonus / dividend handling (backlog). | Narrows the Sprint 7 scope above (no custom assets, fees or manual valuations in this sprint). ETFs as their own kind and fixed deposits were added later in the sprint (rows below). |
| **2026-10-27** | Sprint 7 market data (owner, after the spike): instruments keyed by (source, code); ISIN non-unique, null when junk; each record keeps `isin_at_entry` and the UI says "identifier changed, check your units" when it differs (skipped when null); no remarks-based badge. Load AMFI schemes with NAV above 0 and BSE rows with INE / INF ISINs, excluding government securities and debt series F / G (counts logged). A NAV of 0 or missing never overwrites a price; 5–8 decimal NAVs round to 4, half away from zero; a missing column stops the run and keeps old prices; a day without a file is logged as "no file", not a failure. Rows are never deleted; search offers prices at most 30 days old; holdings always show their price date, with "Old price" after 7 days. One refresh a day at 07:00 IST (`30 1 * * *` UTC) for the previous day's closes. Valuation only in `packages/domain`, none in SQL. | Market-data licence review added to the upgrade checklist in `docs/deployment.md`. |
| **2026-10-27** | Sprint 7 step 7.4 (owner, replaces the 30-day "no current price" rule): every holding is valued at its last known price whatever its age; the price date is always shown, with "Old price" after 7 days and "Stale, over 30 days" after 30 (`priceAge` in `packages/domain`). /investments has tabs All, Shares, Mutual funds, ETFs, Fixed deposits (`?tab=`), each with its own summary; All adds a by-category table; the Overview card shows the four category lines. Fixed deposits: see the next row. | No unpriced banner or not-counted branch. |
| **2026-10-27** | Sprint 7 fixed deposits (owner approved the SQL and formulas): per-user `fixed_deposits` (migration `20261027200000`) in the goals style: bank 1–80, optional label 1–40 (blank is none), principal in paise up to 10^13, rate 0–2500 bp, compounding monthly / quarterly / half-yearly / yearly (quarterly default), start not in the future (FC031), maturity after start and at most 10 years later, edit in place, archived locked except restore (FC030), delete only when archived. Values only in `packages/domain/src/fixed-deposits.ts`: whole periods of calendar months from the start (month-end clamped) compound by (1 + r/(10000·n)); the partial last period earns simple interest B·r·d/(365·10000); exact rationals rounded once to paise, half away from zero; capped at maturity. On the Investments page: invested = principal, value = worth today, profit = interest so far. | Not linked to accounts or Total available; INR only. |
| **2026-10-27** | Sprint 7 wrap-up (summary of the rows above): (1) a tracker, not trading: records and fixed deposits only, no ledger, not in Total available, INR only; (2) sources: AMFI `NAVAll.txt` for mutual funds and the BSE bhavcopy for shares and ETFs (NSE files only after a licence check); (3) prices are the previous close, refreshed once a day at 07:00 IST by `refresh-prices` and labelled "BSE close" / "NAV" with their date, never live; (4) fixed deposits: whole calendar-month periods from the start (month-end clamped), simple interest for the partial last period on a 365-day year, one rounding, at most 10 years; (5) last-known-price rule: every holding is valued at its last price whatever its age, with "Old price" after 7 days and "Stale, over 30 days" after 30; (6) per-kind tabs: All (holdings and deposits, by-category table), Shares, Mutual funds and ETFs (each adds and searches only its own kind), Fixed deposits. | One place to read Sprint 7's rules before Sprint 8 (net worth will need to decide whether investments count). |
| **2026-10-27** | Sprint 8 split (owner): 8a = loans only (add loan, schedule, EMI payments that move money, insufficient-funds warning, in-app reminders); 8b = credit cards and net worth; 8c = cash-flow history and CSV export. Each is its own PR and prod push. | Smaller releases; 8a's due-item model is generic so 8b reuses it. |
| **2026-10-27** | Sprint 8a add loan (owner): "Add loan" → type (Home, Vehicle, Personal, Education, Gold, Business, Consumer / EMI, Loan against property or securities, Credit card EMI, Other with a description) → lender type-ahead (`LENDERS`: banks, small finance banks, housing finance companies, NBFCs, card issuers; any name allowed; quarterly refresh) → details: optional nickname, sanctioned amount, amount taken (not above sanctioned), yearly rate typed as text and stored in basis points without floats, fixed or floating (information only), tenure in months, Ongoing or Starts later. Ongoing: outstanding today (not above the amount taken), EMIs left, next EMI date, and "this month's EMI": already paid (recorded as before tracking, never posted; the next EMI is after today) or still due (the next EMI date is this month's, possibly past). Starts later: first EMI date (after today), moratorium months, and interest during it added to the loan (simple interest, posted with the first EMI paid) or paid monthly (an interest-only instalment each month; months already past are before tracking). The EMI is calculated (goals.ts maths, exact, rounded once) and shown as an estimate; the bank's EMI overwrites it and the schedule follows it (a higher EMI finishes early; the last instalment clears what is left). No card or account digits: four digits in a row are refused in the lender and nickname. | Loan amounts, dates and tenure are fixed once added; names, rate, sanctioned amount and EMI can be edited. Archive, restore, delete only when archived and never paid. |
| **2026-10-27** | Sprint 8a payments (owner): each due EMI is paid from any active bank, cash or other account (balances shown): "Paid" (date defaults to today) or "Will pay later" (planned date and account; the EMI stays pending). Paid posts atomically and once per request key: principal as a transfer to the loan's liability account, interest and fees as expenses (system categories "Loan interest" and "Loan fees & charges"), all from the chosen account; the split defaults from the schedule (one month's interest on what is owed) and every part can be edited. A payment may not take the paying account below zero: "You need X more in <account> to pay this EMI", and the person can pick another account; the EMI card shows the same warning in advance. Edits and voids move all parts together. EMIs dated before the loan was added are before tracking and never post. Credit card EMI is a loan type with the same flow; issuer from the same list, optional nickname, rate 0 allowed (EMI = amount / months), a one-time processing fee and GST go in the fees of the first payment. | No double counting: principal is never an expense; a loan account is never in Total available. |
| **2026-10-27** | Sprint 8a reminders (owner): in-app only. The bell and an Overview "Due soon" card show EMIs due tomorrow (within 24 hours; entries have no time of day), due today, overdue, and the day before and on a planned pay date, derived from stored dates (`packages/domain/src/due-items.ts`), no scheduled job. Email, web push and phone push are a later notifications step (backlog). | |
| **2026-10-27** | Sprint 8a SQL review (owner, changes): (1) a shortfall is a warning, not a block: `pay_due_item` and `edit_due_payment` take `p_allow_shortfall` (default false); without it FC035 (detail = shortfall) is raised, and "Pay anyway" sends the same request key again with it; this replaces "may not take the paying account below zero" above. (2) Deleting a planned account clears the whole plan (date and account). (3) Account names need not be unique; a loan account is named after the nickname or lender and shown as "<name> (loan)" in lists. (4) `loan_category_id` adopts an archived same-name category (restored) and never returns null. (5) SQL due dates come from one function, `loan_due_date`, checked against the domain by a generated parity test. (6) Loan accounts are never in Total available, account pickers, the Accounts page or balances. Optional parameters of `create_loan` and `update_loan` come last, with defaults. | Approved 2026-10-27. |
| **2026-10-27** | Sprint 8 due items (owner): one generic model for anything due on a date and paid from an account (`due_items` + `due_payments`): due date, amount due, optional minimum due, status (pending, paid, before tracking), planned pay date and account, paying account, the atomic idempotent posting, the shortfall refusal, the in-app reminders and the Due soon card. Loan EMIs and moratorium interest in 8a; card bills in 8b add only the card-specific parts (see Sprint 8b). | 8a must not block 8b. |
| **2026-10-27** | Liability boxes (owner): the Loans & Liabilities page (capital L) has three boxes: Long-term (loans, 8a), Short-term & operational (credit card dues and EMIs, informal borrowing: 8b), Statutory & legal (income tax payable, fines, unpaid e-challans: 8d). 8b adds informal borrowing (liability account, optional due date, part payments as transfers, interest as an expense); new 8d statutory dues (type, amount, due date, paid / unpaid, reminders; payment is an expense, not a transfer). Net worth counts all three boxes. Never store card numbers or any digits of cards or accounts. | Same due-item model throughout. |
| **2026-10-27** | Sprint 8a web page (8a.4): loan badge Paid / Due / Overdue, plus "Not due yet" before anything has fallen due (a loan that starts later) and "Closed" once nothing is owed; EMIs left after a loan is cleared show as "Not needed" and never remind. The EMI card warns ahead of time against the planned account, otherwise only when no account can cover the EMI (named after the one with the most money). Loan screens show account names only (no last four digits). Pending schedule rows are estimates from what is owed now. The bell's list streams from the app layout. | Built on the shared view `packages/api/src/loans/view.ts`, so mobile shows the same. |
| **2026-10-28** | Sprint 8 order and rollout (owner): 8b credit cards and informal borrowing, then 8d statutory dues, then 8e net worth (all three boxes), then 8c cash-flow history and CSV export. Each step branches from the previous one's branch (8b from `sprint-8a-ui`); draft PRs stay stacked and unmerged; the owner runs `db push` on dev per approved migration. Prod once at the end (`docs/deployment.md` 4c): merge the stacked PRs into `main` in order, then backup, dry run listing exactly the Sprint 8 migrations, push prod, live check. | Replaces "own PR and prod push" per step and the 8a prod rollout before merging PR #35. |
| **2026-10-28** | Sprint 8b SQL review (owner, approved with changes): liability kinds only in `is_liability_kind` / `LIABILITY_ACCOUNT_KINDS`; card purchases are expenses on the card (recurring too, starting on or after the day the card was added), refunds by void; a statement once per card and date, on or before today, owed measured on its date, the difference posted as an expense only when positive and a category is picked; bill = total − card EMIs ("Card EMIs are paid from the loan row"); one active payment per bill (a part-paid bill closes), plus `pay_card` for any amount up to what is owed (FC047 "record the missing purchase first"); `card_sync_due` marks a bill paid once transfers dated on or after its statement cover it (pending again after a void), `card_bill_paid` / `card_bill_progress` drive "Minimum paid" / "Part-paid" and stop reminders once the minimum is covered; borrowing received into an account (posted) or earlier (owed only), repayments as transfers plus interest as an expense, the due item closes when nothing is owed; archive only at a zero balance (credit included); delete only without history; the difference expense and the money-received entry change only with their statement or borrowing; no digits in issuer, nickname or who you owe. | Error codes FC045–FC051. |
| **2026-10-28** | Sprint 8b web (owner): the "Short-term & operational liabilities" box lists credit cards (owed, limit used with 80% / 100% warnings, latest bill and due date, badges Due, Overdue, Paid, Minimum paid, "Part-paid, X left"), card EMIs (moved from Long-term, with Link to card) and money borrowed from people (what is still owed). Pay card defaults to the pending bill (full, minimum, custom: closes it) with "Other amount" (does not close it until covered). A card is offered only as "<name> (card)" for expenses and recurring expenses, with the limit warning; never in income, transfer or payment pickers, the Accounts page or Total available (`cardAccounts` in the ledger context). Due soon, the bell and the Overview list card bills (until the minimum is covered), borrowing due dates and "Add your <card> statement" (from the day after the statement day). | Shared view `packages/api/src/cards/view.ts`, so mobile can show the same. |
| **2026-10-28** | Sprint 8b follow-up SQL review (owner, approved with changes): `has_digit(text, min_run)` counts every Unicode decimal digit plus superscripts and subscripts, a run may mix scripts (parity with `packages/schemas/src/digits.ts`); card issuer, nickname and who you owe refuse any digit, card product a run of 3, borrowing reason and loan lender / nickname a run of 4 (loans `NOT VALID`: earlier rows untouched). Card product from `CARD_PRODUCTS` (names carry the issuer) or typed under Other; the card account is named nickname, else product ("<issuer> <typed>" for Other), else issuer. Borrowing: relationship (family, friends, others), optional reason, how much to return (≥ borrowed; the extra is interest), and only with a return date: once (seq 0) or 2–60 monthly instalments (seq 1…n, the return day clamped to the end of each month, not chained; floor amounts, the last takes the remainder; interest spread on the cumulative amount, rounded down once per instalment, so it never exceeds an instalment). Each due item names the account it is paid from; nothing moves until the person confirms Paid. Repayments cover items first in, first out (interest first within one); a part-paid item stays pending; all paid once nothing is owed. `set_borrowing_return_plan` (SECURITY DEFINER, own borrowing, locked) rebuilds the items and drops "Will pay later" plans. The paying account is required only by the functions (set null if deleted). Old borrowings backfilled: amount to return = borrowed, a due date becomes a one-time plan. Net worth (8e) counts only principal still owed. | Migration `20261028210000`; CI upgrade check `supabase/upgrade-checks`. The borrowing E2E test is `test.fixme` until the web step. |
| **2026-10-28** | Sprint 8d SQL review (owner, approved with changes): `statutory_dues` (income tax payable, fine, other statutory due) with one `statutory_due` due item; no liability account, nothing posted until paid. Paying posts an expense in "Taxes" (tax, other) or "Fines & penalties" (fines; and interest or a penalty on a tax due, not part of the amount due); system categories adopted by name, never null. Part payments: `due_payments.allows_parts` (set only by the guard), paid once active payments cover the amount; FC052 more than is still due, FC053 archived, FC054 amount below what is paid. Due date required (past allowed); fine details (vehicle kind, state, city from the shared lists) optional; description without a run of 4 digits; optional paying account on the due item. Archive only once fully paid; delete only without payment history. | Loans and card bills keep one active payment. |
| **2026-10-28** | Sprint 8b follow-up web (owner): Add borrowing asks the relationship, reason, how much to return ("Same as borrowed"), and only after a return date "How will you return it?" (one-time settlement or instalments, "First instalment on"), the account it is returned from, a schedule preview and "Nothing is deducted until you confirm Paid". Each instalment has Pay (prefilled from its account and what is left of it, split into principal and interest; asks for another account if that one is archived or gone) and Will pay later; Due soon and the bell list each instalment. Edit return plan warns that Will pay later plans are dropped; borrowings from before show "Add details". Add card: issuer and card dropdowns, Other typed, optional label. | PR #39; QA tests in `borrowing_followup_qa.test.sql`. |
| **2026-10-28** | Sprint 8d web (owner): the "Statutory & legal liabilities" box lists dues with what is left and badges (Due, Overdue, Part-paid X left, Paid), archived collapsed; Add / edit due (fines: vehicle, state, city from the shared lists; no challan, RTO or vehicle numbers); Pay prefilled from the due's account and what is left, interest or penalty on tax dues only, Pay anyway, edit / void, Will pay later; archive once paid, delete without history. Reminder links from the bell and the Overview open the pay dialog (`/loans-liabilities?pay=<id>`). | PR #41; QA tests in `statutory_dues_qa.test.sql`. |
| **2026-10-28** | Order after 8b (owner): (1) 8b follow-up (borrowing details, card product list, F1), (2) 8d, (3) 8e net worth, (4) 8c, (5) prod rollout once at the end: backup, merge PRs #35, #36, #37 and the next ones in order, dry run listing exactly the Sprint 8 migrations, push prod, live check. | Scope in "Sprint 8b follow-up" below. |
| **2026-10-28** | Statement import (owner): planned as Sprint 9 (web; credit card PDFs, then bank CSV / Excel, then bank PDFs, on one shared reader), after the Sprint 8 prod rollout; order 8d web, 8e, 8c, prod, then statement import. Client-side PDF parsing, password never leaves the browser, confirmed lines only, re-import is a no-op. | Full decisions in the Backlog item; roadmap renumbered: AI insights is Sprint 10, notifications 11, mobile polish 12, release 13. |
| **2026-10-28** | Sprint 8e net worth (owner): net worth = Total available (unchanged) + shares / funds / ETFs at the last known price + fixed deposits at today's value (the maturity amount once matured) + a liability account in credit as its own asset line "Card credit (overpaid)" − loans (owed + moratorium interest not yet added; card EMIs are loans) − cards owed (the card account) − borrowings (principal only) − statutory dues left. Due items are never subtracted (the account balance holds what is owed). Profile currency only; other currencies and holdings without a price listed as "Not included"; archived items out; no new rounding (sums of existing minor-unit figures). Each line shows its as-of date (prices: oldest to newest price date), the card the date and time zone, every flag its reason (Old price, Stale, Estimate, Matured). A part that fails to load: no total, the loaded parts shown with "Couldn't load X" and Try again. An Overview card in its own Suspense boundary, no nav tab; the trend is 8c. No migration. | One pure function for web and mobile; a property test checks the sum against every account balance. |
| **2026-10-29** | Sprint 8c reports (owner): a "Reports" tab (`/reports`, also on the phone tab bar or its More menu). Cash flow per calendar month (default the last 12 months, 3 / 6 / 12 / 24 or custom months, at most 24): income, expenses, net, savings rate ("—" without income, may be negative), the current month "so far", each month's largest category and the top 5 for the range; one `dashboard_breakdown` call per whole month, so a month equals the Overview's. Transfers (including principal paid to loans, cards and borrowing) are never income or expenses. Net worth trend: month-ends in the profile time zone and the last point today, with the 8e rules from `account_balances_at` (migration 20261029120000: own rows, security invoker, signed-in only, at most 120 dates, none in the future; an account counts from its opening-balance date until its archive date as a local date; voided entries never count, "as corrected"); moratorium interest until the day a payment adds it; fixed deposits by formula from the start date until archived; a statutory due from the day it was added, minus payments by then, until archived, at today's amount; shares, funds and ETFs excluded and labelled "Excluding shares, funds & ETFs", with today's net worth including them and the investments figure beside it; the trend starts at the first point with data. CSV export (`/reports/export`): the person's own session only, zod parameters (range up to 10 years, optional account or category, voided off by default), reads of 1,000 rows, at most 10,000 rows (413 above), current versions only; columns Date, Type, Amount, Currency, Account, To account, Category, Payment mode, Note, Voided; only the text columns get the leading-apostrophe guard (= + - @ tab CR); UTF-8 with BOM, CRLF; `Content-Disposition: attachment`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `maxDuration` 15 s; file name has only the dates; nothing logged or stored. | PDF export and a full "Export my data" stay in the backlog. |
| **2026-10-29** | Sprint 8c web: a phone fits five tabs, so the tab bar is Overview, Activity, Goals, Investments and More; More lists the pages not in the tab bar (Income, Recurring, Loans & Liabilities, Reports). Export cap and `maxDuration` from a CI measurement on the throwaway database (10,000 rows: median 348 ms through the route, 724 ms through the form; 413 in 257 ms): cap 10,000, 15 s unchanged. | Liabilities moved from the tab bar into More; desktop sidebar unchanged. |
| **2026-10-29** | Sprint 8 prod rollout (owner, `docs/deployment.md` 4c): stacked PRs #35–#44 merged into `main` in order; prod backed up; dry run listed exactly the five Sprint 8 migrations (`20261028120000`, `20261028180000`, `20261028210000`, `20261028230000`, `20261029120000`); pushed; the 4c verification query returned all `true` and the live check passed. | Sprint 8 is live (web). Next: the quick pre-launch checklist items, then Sprint 9. |
| **2026-10-29** | Sprint 9a card statement import (owner): order 9a.1 reader, 9a.2 generic then PNB parser (issuer name only, from PNB's own pages; layout from the owner in fake values), 9a.3 pdf.js in the browser (exact version, eval off, worker bundled, no CDN, size and page caps, a clear message for scanned PDFs), 9a.4 review, 9a.5 save. Per line the date, amount and Dr / Cr are read first, then runs of 4+ digits are stripped from the description only. Skipped payments, refunds and EMI lines are listed in a notice, never silent. Fee, interest and GST lines start ticked. Ticked lines are saved first through `record_transaction`, then `enter_card_statement` with the bill total (a test proves no double count). The request key (UUID v5) comes from the original parsed values only; the same key with edits shows "Already imported" and never overwrites. The server action caps line count, amount and date range. Open: `enter_card_statement` uses the category the person picks for the difference (no system category), so fee lines need the owner's choice; proposed a "Bank charges & interest" system category by migration, not "Utilities & bills". | Plan approved 2026-10-29. |
| **2026-10-29** | Sprint 9a PNB and categories (owner): fee, interest and GST lines and the Enter statement difference default go to the system category "Bank charges & interest" (`system_key` bank_charges, every user, adopted by name; migration 20261029180000); every category with a `system_key` can be renamed, never archived (FC042 "This category is used by the app and can't be archived"). PNB card statements (layout from the owner in text): Invoice Date = statement date, Total Amount Due = bill, Payment Due Date, Minimum Amount Due; lines by Transaction Date (Post Date ignored), Dr / Cr; the Network/Last 4 Digit cell is dropped in the parser; label-only total rows, ads, reward points and limits ignored, nothing read after "End of Statement"; self-checks Previous Balance + Purchases + Cash Advances − Payments = Total Amount Due and Dr lines = Total Invoice Value, a mismatch shows "Check this statement" and never unticks. Bank statements (9b, no parser yet): ignore everything above the column header row (account number, name, address are never kept); balances may have thousand commas, amounts none; Date, Instrument ID, Amount, Type (DR/CR), Balance, Remarks; newest first; Remarks wrap; UPI remarks keep the payee only; balance-chain self-check. | Synthetic fixtures only. |
| **2026-10-29** | Sprint 9a QA fixes (owner): an import key resolves through `replaces_id` to the latest version of its edit chain (TypeScript, batched per level, depth limit 20, no migration), in the review and in the save check. The proxy does not redirect a signed-out server-action POST to `/loans-liabilities/import` only (opt-in list `SIGNED_OUT_ACTION_PAGES` in `apps/web/lib/auth/routes.ts`; every other page and action still redirects, unit-tested); those actions check the user themselves and RLS refuses anon, so the page keeps its state and shows "sign in again". No action uses elevated credentials. |
| **2026-11-04** | Web fonts are self-hosted from npm (`@fontsource-variable/manrope` and `@fontsource-variable/dm-sans`, SIL OFL 1.1) instead of `next/font/google`. | No font is fetched from Google at dev, build or run time, so builds work offline. Same variable font files Google served; `--font-manrope` and `--font-dm-sans` unchanged, with the same metric-matched Arial fallbacks. |
| **2026-11-04** | Sprint 9a diagnostics (owner): under "rows could not be read", a "Copy layout" button copies, per unreadable row, its page and row, and per PDF piece its kind (date, text, number, amount), x, width, characters and baseline offset (dy), rounded; never text or digits from the statement. The import page remounts per card id, so another card's page starts empty. | Lets the owner send a real file's layout without sharing it; the layout stays on the device until copied. |
| **2026-11-04** | Sprint 9a complete (owner). Card statement PDFs are read in the browser by a TypeScript reader (`packages/domain`, pdf.js on web): the file and any password never leave the device. One issuer reader: Punjab National Bank only. Self-check gate: a statement whose summary, purchases or invoice total checks fail shows "Check this statement" and Save waits for "I have compared these lines with my PDF"; another issuer is reviewed with the general reader only when it verifies itself, with a note. Honest message otherwise: "We can't read [issuer] statements yet..." (no review, no Save; add purchases by hand or use Enter statement). Web fonts self-hosted from npm (Fontsource variable Manrope and DM Sans), with a browser test. | Known limitations kept: two tabs saving at once can both report "saved" (each line posted once); a parser change that alters parsed values changes line keys (an earlier import then shows as Possible duplicate). How to add an issuer: "How to add a new issuer parser" under Sprint 9. |
| **2026-11-04** | Sprint 9b plan (owner): the person picks the bank account; lines before its opening balance date are skipped. Debits default to an expense; credits start unticked with a required choice (income with a source, transfer from an own account, refund, skip), nothing posts until ticked. Card payment on debits only, through the card payment path; transfers never post as income or expense. A line matching a transfer already recorded from the other account's import is Already imported, never posted twice. Payee labels remembered within one import only. The balance chain and the statement's opening / closing gate Save; the app's closing balance is a soft warning only. CSV now, no Excel. Refunds: the ledger can't post a negative expense (amounts are positive, the category kind must match the type), so refunds are skipped with a note and become separate work. | No migration. |
| **2026-11-04** | Sprint 9d generic bank reader (owner): read by structure, not by bank. Acceptance is endpoint reconciliation, opening + credits − debits = closing to the paisa, whatever the row chain does; without printed endpoints, the chain must hold on every row after same-date reordering. No percentage anywhere. The chain only flags rows (same-date rows reordered first); a Dr / Cr or column that disagrees with the balance movement is flagged unless the totals reconcile with the markers as printed. Day-first dates that run out of order fail the file. PNB and the CSV reader stay the known-good path; the generic reader is the fallback. | No migration. Flagged rows are shown as unreadable and never saved; Save needs "I have compared these lines". |
| **2026-11-05** | Sprint 10a (owner): a repeating entry reuses `recurring_rules` (no second mechanism): the rule starts on the entry date and the entry is its first confirmed occurrence, so the one-entry-per-occurrence index keeps it from counting twice. A source's rate comes only from its recurring rules, never from past entries. Overview cards are always this month. Inactivity sign-out is 2 hours, detected in the browser (pointer, key, wheel, scroll, touch; shared across tabs through localStorage; a fresh sign-in counts as activity), and ends the session with Supabase `signOut` (scope local). No Supabase Auth setting was changed. Plain wording (the page keeps the name "Transactions", owner): "Everything", "Recent activity", "Search…", dialog titles name the thing ("Add expense", "Edit income", "Void this transfer?"); "transaction" stays in database names. | Faster daily entry and labels that say what a figure is (an actual, a rate or a balance). The idle timer runs in the browser only, so a closed browser's session ends at its next page load or by the Supabase session settings, not exactly at two hours. |
| **2026-11-04** | Sprint 9c refunds (owner): a refund is its own entry type (not a signed entry, not a link-only record): a positive inflow in an expense category, optionally linked to the purchase. It counts on its own date, so a category's net can go below zero. Only linked refunds are capped at the purchase, counting live rows only; unlinked refunds are uncapped. A voided purchase keeps its refunds and the link clears (no block, no cascade); an edit moves the links. A card may go into credit: an asset in net worth, never in Total available. `enter_card_statement` measures owed net of refunds, and a zero bill on a card in credit posts no difference. One migration, covered by the db-upgrade CI job (existing users see no change). | Migration 20261104120000; error codes FC055–FC057. |
| **2026-11-05** | Sprint 9d complete (owner). Bank statements from any bank are read by a generic, structure-based reader (`statement-bank-generic.ts`): the header row is found by what it names (date, description, debit and credit or one amount column with or without Dr / Cr, balance), not by bank. Endpoint reconciliation is the acceptance test: opening + credits − debits = closing to the paisa; without printed endpoints, the balance chain must hold on every row after same-date reordering. The row chain only flags rows (shown as unreadable, never saved); it never accepts or rejects the file on its own. The PNB parser (and the 9b CSV reader) stay first as the known-good path; the generic reader is the fallback (`readBankStatement`). A masked "Copy layout" diagnostic (kinds and geometry only, never text or digits from the file) is on both the review screen and the couldn't-read message. | No migration. Known limitations kept: a scanned PDF has no text; a page footer printed one line below the last row can merge into it. |
| **2026-11-05** | Sprint 9 complete (owner): 9a card statement import, 9b bank statement import, 9c refunds, 9d generic bank reader, all on `main` (web). Next: the pre-launch checklist (`docs/next-session.md`), then Sprint 10. | Known limitations of 9a–9d kept as recorded in their rows. Excel (.xlsx) import and the SBI layout added to the Backlog. |
| **2026-11-05** | Sprint 10a complete (owner): "Repeat this?" on add income and add expense; sign-out after 2 hours without activity, shared by every tab; plainer wording; four Overview cards, always this month; three Income cards; income sources show actual amounts this month and this year, and a rate only from active recurring rules (a total is never shown as a rate). Next: Sprint 10, the Roma assistant, step 10.1. | The idle limit is 2 hours in production: the server's `IDLE_LIMIT_MS` may only shorten it (10 s to 2 h) and is ignored when `VERCEL_ENV` is production; nothing from the browser changes it. Tabs sharing one clock is unit-tested; the idle E2E runs in real time against a 20 s server, with no fake clock. Voiding a version an edit just replaced closes the dialog, refreshes the list and says nothing was voided. Mobile unchanged (backlog). |
| **2026-11-05** | Sprint 10 plan (owner): the assistant is Roma, direct and not flattering. Claude Haiku 5.5 first behind our own provider abstraction (no LangChain); tools wrap existing loaders under RLS; no answer text streamed before validation; an answer with a number not matched to a tool result is refused, never corrected. Caps on the server: global and per-person monthly spend, a per-person daily limit, a one-row database kill switch; only a real provider call consumes budget. No service-role key in the web app: the ledger is written by three security-definer functions. Descriptions are not sent in 10.1; from 10.2 at most 20 per search, re-cleaned, with the same notice in Settings and in Roma. Web research (Tavily) is step 10.8, last; until then estimates use the person's own data only. | Figures stay deterministic and auditable; spend can't exceed the caps from the browser. Tavily's terms don't settle commercial use on the free plan: written confirmation before any commercial launch. |
| **2026-11-06** | Roma's opening screen (owner): before any question, two lines of static text, "Good morning, <first name>." (the profile's display name, left out when missing; morning, afternoon or evening in the person's own time zone, the same helper as the Overview greeting) and "I’m Roma, your Intelligent Finance Analyst. What do you want to know?". In the question box Enter sends and Shift+Enter adds a line; the send button stays. | The greeting is not a model call: it costs nothing and skips the output check. Conversation history stays in 10.3. |
| **2026-11-06** | Sprint 10.2 tools: each wraps the loader its page uses (`transaction_summary`, `dashboard_breakdown`, `list_transactions`, `loadIncomeData` + `summarizeHoldings`, `loadNetWorthData` + `netWorth`, `loadLoansData` + `buildLoansView`) under the person's RLS. Rates are a figure kind of their own (basis points), allowed in an answer only as the tool formatted them. Search sends at most 20 entries by account and category name (never digits or IDs); descriptions only after agreeing in Roma, re-cleaned (digit runs of 4+, anything with `@`, 80 characters). Money borrowed goes by relationship ("Borrowed from friends"), never the lender's name. Settings has its own descriptions toggle (shown while Roma is on, with the date agreed): withdrawing sets `roma_descriptions_ok_at` to null and leaves Roma on; turning Roma off still clears it. No migration: the consent column, trigger and grant came with 10.1. | Same figures as the screens, no new arithmetic; a person lent money is not named to a provider. |
| **2026-11-06** | Sprint 10.3 conversation memory (owner): `ai_conversations` and `ai_messages` (one row per question and answer), owner-only RLS, deleted with the account; no client writes: turns only through `roma_record_turn`, which needs the caller's own settled `roma_usage` row and is idempotent per request id (a retry returns the stored turn). Stored: question, answer text, as-of date, periods, tool names, whether descriptions were sent; no tool payloads. A question is sent with the last 3 turns as text and a summary built in code (questions, tools and periods, no answers, so no figures) in a third system block; an answer that quoted descriptions is left out once consent is withdrawn. Only answered turns are stored; turning Roma off keeps the history. Retention: deleted 180 days after the last message (daily `pg_cron`), stated beside the history list and in Settings; delete one or all at any time. At most 100 turns, then a new conversation. | Checked live on Haiku 5.5 with the history-editing check enforced: rebuilt plain-text history plus a summary is accepted and the question's own thinking blocks stay valid; an edited earlier turn is rejected. History is never a source of figures (figure check, unit-tested). |
| **2026-11-06** | Sprint 10.4 goal check (owner, plan approved with additions): the verdict is computed in code (`goalProjection`, `packages/domain`), never by the model. Rate: the median monthly net (income minus spending, Reports' figures) over the last 6 complete months, profile currency only (other currencies ignored, not added); a month with no records is not counted; 3–5 months with records gives a verdict marked thin; under 3 gives "Too early to say." with no projection. Each month's free money = median − pending loan, card EMI and borrowing instalments in their month (principal only when that loan or borrowing was paid in the months measured, the whole instalment otherwise) − unpaid statutory dues in their due month − other active goals' `savingPlan` monthly amount until their target month; card bills are not taken off again (purchases are already spending). Reached in the first month the running total covers what is left; horizon 10 years or to the target month. Verdicts: Yes / No (save X more a month, rounded up, or move the target to the month it is reached) / Too early to say; no date: Yes by month or No within 10 years; past date: No, still needed now, and when it would be reached. The answer must start with the verdict word or the code-built summary is shown instead. Roma shows the verdict, the figures (each other goal as "Assuming you keep saving for your other goals") and the assumptions, including that a statutory due paid in the months measured is already inside the median while an unpaid one is deducted again (deliberately conservative). | No migration. Figures and dates the answer may quote are all in the tool output, so the figure check still applies. |
| **2026-11-06** | Sprint 10.5 trip check (owner, plan approved with two decisions): the estimate comes only from the person's own trip goals (cost lines) and past travel runs: Travel-category expenses (icon `travel`) no more than 3 days apart in the last 24 months, runs over 30 days left out. A run is used only after the person confirms travellers and domestic or international, and picks one of its two figures, both added up from the records: the Travel category, or all spending in those dates ("which may include things unrelated to the trip"). Confirmations are not stored; they last for the conversation. Scaling: a goal's transport and visa/insurance per traveller, its other lines per traveller-day; a run per traveller-day; N nights = N + 1 days; same scope only; the median of the comparables. None: "I can't estimate this from your records.", never a guess. The verdict is `goalProjection` with the estimate as the target and the travel month as the date; it also names dated goals that would go from on time to late, and the change needed (more a month, a later month, fewer nights or travellers). | No migration. No web research until 10.8. |
| **2026-11-06** | Sprint 10.8 web lookups (owner, plan approved with changes): Tavily behind a `SearchProvider` adapter; queries only from a server template on 10.5's known-place list; a web figure is kept only if its URL is one of this request's results and its amount is in that result's text; the verdict comes from the person's records alone and is shown first, a web-assisted verdict only as a separate marked line; caps and a search kill switch in `roma_settings`, credits reserved per question in `roma_search_usage`. Snippet measurement before the UI with the owner's key from `apps/web/.env.local`. Tavily's written confirmation on free-plan commercial use is on the pre-launch checklist. | A wrong web price can't change the records-based verdict; search credits can't pass the caps from the browser. Migration `20261107120000_roma_search.sql`. |
| **2026-11-07** | 10.8 follow-up (owner): with no comparable in the records, the trip check's records verdict is "No estimate from your records." (was "I can't estimate this from your records."), and when web lookups are on the model is told to look up the trip's cost lines anyway. The web line is then marked web-only ("Web estimates only, no basis in your records"; its summary says it rests entirely on web prices) and the check carries "No outside prices were looked up." so the lookups line replaces it. Prices still found in code with their source, picked by id, credits counted as before. | No migration. The records verdict is unchanged by web prices. |
| **2026-11-07** | Amounts by placeholder (owner, after a prod Goa answer was refused for a made-up 1000 to 2000 range): the model never writes an amount. Each tool figure is sent with a placeholder made from its label (`{fig:trip_estimate}`), each kept web price and web total with one of its own (`{web:3}`, `{web:total_inr}`); the figure and subject checks read the answer with placeholders blanked, then the server fills each one in (a web price as currency and amount, without what it covers), dropping a currency sign or code the model wrote beside it. An unknown placeholder becomes "[amount left out]". A bare money-shaped number still goes through the figure check: one matching a figure passes (code-built summaries the model copies stay valid), anything else is refused. | No migration. Answers are stored with the amounts filled in. |
| **2026-11-07** | Web price ranges and bounds (owner): a range in a result ("$40 to $60", "₹3,000–₹5,000", "40-60 USD", "₹3-5 lakh", "between $40 and $60") gives both ends as prices with their own ids, linked (low below high, or it isn't a range); keeping either end keeps both with the same label and basis, and `web_price_figures` offers the range placeholder ("{web:12} to {web:13}"). "from", "starting at", "as low as", "onwards" mark a lower bound, "up to", "under", "below" an upper one, shown with the price. The text around each price is still sent. | Turns the commonest refusal (an unkept range) into a supported answer. Totals use each cost line's lowest and highest kept price, so a range gives a range total. |
| **2026-11-07** | Bounded web totals (owner): a total fed by any "from" price (also "from about") is a minimum, written "at least" its low end and checked at that amount; by any "up to" price a maximum, "at most" its high end; by both, its range said as neither. The web-assisted line says the same. | A "from" fare can't be presented as an estimate of the trip. |
| **2026-11-07** | Sprint 10.9 detailed plans (owner, plan approved with decisions): "plan my trip to X" and "can I buy a bike/car/house" open an intake written in code, asking only the fields the question didn't give; every field can be skipped and a skipped field makes the lines that need it "no estimate" while the plan still runs. Code sends the lookups (one per trip cost line a goal doesn't cover, plus route carriers and 4- and 5-star hotels; price and first-year insurance for a listed vehicle; none for a house). One model round picks prices and names by id and writes no prose; the chat summary, the modal and the PDF are all written in code from one checked plan, stored as `ai_messages.plan` (size, shape and blocked keys checked in the database). Carriers only from a list in code, hotels only with a 4- or 5-star mention in the same sentence, both shown as "listed on <site>", never as Roma's recommendation. Trip goal lines are scaled to the plan; a buffer of 10% of the estimated lines; the records verdict first, then the plan total checked on the same projection, with what would make it fit. If the model's round fails or the deadline comes first, looked-up lines are "no estimate" with their pages listed and the credits are settled, never a failed plan. Plan credits: `search_plan_reserve_credits` 8; daily search credits 16. Save as PDF is the browser's print with a print-only copy; a reopened plan says when it was made and that web prices may have changed. | Migration `20261107180000_roma_plans.sql`. No live fares or room rates: the plan says so. |
| **2026-11-08** | 10.9 plan sanity and context (owner, after a dev plan showed "INR 5 a person" for a flight): rupee prices outside a plausible range per line are dropped and the line says how many (flight a person ₹1,500–40,000 domestic, ₹8,000–2,00,000 international; hotel a night ₹600–60,000; food and local travel a person a day ₹200–10,000 and ₹100–10,000; sightseeing a person ₹200–20,000; other currencies not range-checked, never converted). Each price carries what it is for (hotel or area, kind of meal, mode, place), found in code next to it on its page; food lists named dishes, sightseeing well-known places, shopping is never estimated and lists what the place is known for buying, all from lists or patterns in code with their pages. Hotel names with a site, a domain or page words are dropped; names are kept once, compared without "The", the destination or "Hotel". Trips also ask where from (always shown); a plan with no model call is settled, not released, so it is saved. | No migration (optional nested fields). |
| **2026-11-08** | 10.9 a price needs its subject (owner): a trip price is kept only when code finds what it is for next to it on its page (transport: an airline from the carriers list; stay: a hotel or property name, an area alone no longer counts; food: a kind of meal, or "food for a day" when none is named; local travel: a mode; sightseeing: a named place or a tour from a list). Prices without one are never offered to the model and each line says how many were dropped; a line left with none is "no estimate" with its pages. Hotels are one dataset with the stay line: a hotel with a rate (the rate in its own sentence, never a neighbour's) is a stay price, one without is listed on the line as named, not priced; `plan.hotels` is null for new plans (older ones still show their list). A budget plan's hotels lookup is "budget hotels in X with prices per night" with no star mention needed: live (Goa, Jaipur) it named 8 properties each but tied a rate to none (prices there are generic ranges, or follow the name), so a budget stay line still often has no estimate; accepted. | No migration (`about` stays optional in the stored shape). |
| **2026-11-08** | 10.9 one currency per plan (owner): only prices in the profile currency are offered or used; a line whose prices are all in another currency is "No estimate: prices found only in USD. They aren't converted."; a mixed line says how many it left out. Nothing is converted (no rate source), and the assumptions say so. The plan has one total. | No migration. |
| **2026-11-08** | 10.9 more prices kept (owner, after a Delhi-to-Chennai plan priced only transport): (1) a domestic trip's priced lookups end "in rupees" and ask Tavily for Indian pages first (`country: "india"`); (2) a price whose own words don't say what it is for takes it from its page, in code: the title, else the address, of the kind its line's lookup asked for (a taxi firm's site is "taxi", a hotel's own page its name, a food guide "food"); a listing page or one about nothing still drops it; (3) prices in USD, EUR, GBP, AED, THB, SGD, MYR, LKR or NPR are converted to the profile currency with a fixed, dated rate table in code (`rates.ts`, refreshed quarterly: the refresh-prices job reads only AMFI and BSE, which publish no rates), exactly in integers; the original amount from the page is always shown beside "about ₹…", the rate and its date are in the assumptions, and the plausible range is checked after conversion. Other currencies (JPY, say) are not used. Supersedes "never converted" above. | No migration; `PlanPrice.converted` is optional, so stored plans still read. |
| **2026-11-08** | 10.9 listings, units, food guides (owner): (1) stay, food and local-travel lookups read up to 60 prices a page (12 still offered to the model per line), and a stay price on a listing page (Kayak, Trivago, Booking, Expedia, MakeMyTrip) takes the hotel named in its own card, just before it: the name the card repeats most, else one with a lodging word; a page's averages still have no hotel and are dropped. (2) The unit next to each price is read in code (right after it, else in its own table cell or clause): food and local travel use only prices written per day; per km, per trip, per hour, outstation, add-on charges (driver allowance, tolls, hill-station charges) and unstated ones are dropped and counted by reason; a stay price per km, hour, trip or month is dropped. A per-day price is counted per day whatever basis the model picks (new basis "day": the whole party, a car's day hire). (3) Cost-of-living and food-cost guides are a food page. A ₹ sign glued to a word ("80 km₹2,800") is now read. | No migration; "day" is a new optional basis in the stored plan. |
| **2026-11-08** | 10.9 trip verdict from both signals (owner): money (the plan total on the same projection: free money by the travel month after other goals) and past trip (the total against one travel run as spent, unscaled: the most recent of similar length, within 2 days or 25% of the plan's days, else the most recent; labelled "who went and where isn't known"). Yes if money holds; money fails but the total is at or below the past trip: "Not yet.", the money is the constraint, not the trip; both fail: No; money unknown: no verdict. Shown after the records verdict with both signals' figures; stored as `verdicts.both`. A run confirmed in the conversation can't be used: confirmations aren't stored (only question and answer text), so the plan can't read one. | No migration (nested optional key). `loadTravelRuns` shared with trip_check; `pastTripRun` in packages/domain. |
| **2026-11-08** | 10.9 "Add to my goals" (owner): the plan modal shows the normal goal form, prefilled in code from the checked plan (`lib/ai/plan/goal.ts`): a trip goes to a trip goal (transport + local travel → Transport, sightseeing → Activities, stay, food, buffer; travellers, nights + 1 days, the state or country when the destination is one, hotel for a comfort or luxury stay), a bike or car to a vehicle goal (make, model, price, extras), a house to a house goal; each figure is the line's higher end in the profile currency (a minimum's own figure); the trade-in or deposit is the amount already saved; the target date is the plan month's first day, or today once that has passed. Empty fields and what to check are listed above the form; nothing is saved until Add goal. The goal links to the plan's turn (`goals.plan_message_id`, set on insert only, checked by a trigger to be the person's own turn holding a plan, one goal per plan, set null when the conversation is deleted); the plan then shows "Added to your goals as …" and the goal is an ordinary goal for Roma. The plan now keeps its intake request (`intake.request`, optional) so older plans prefill less and say so. Intake: every answer is checked in code and a message names the question and the reason; a month typed as text (Safari shows a text box for a month picker) is read ("March 2027", "03/2027"). | Migration `20261108120000_goal_from_plan.sql` + pgTAP. |
| **2026-11-08** | 10.9 standing rules for plans (owner, restated for the handoff): (1) every web price needs its subject, what it is for, found in code next to it or from its page, else it is dropped and counted; (2) one currency per plan: prices in other listed currencies are converted with the fixed rate table in code (`rates.ts`, dated, refreshed quarterly), the original always shown beside it, others not used; (3) the records-only verdict always comes first and is never changed by web figures; (4) a trip's verdict has two signals, free money by the travel month after other goals, and the plan total against a past trip as spent; (5) shopping is never estimated; (6) names and prices are extracted in code and picked by id, never typed by the model; shown as "listed on ‹site›", not Roma's recommendation. | Applies to purchase plans that suggest models too. |
| **2026-11-09** | 10.9 plan modal redesign (owner, references in `docs/design/roma`): header (eyebrow "Roma · Travel plan" or "Roma · Purchase plan", route and month, nights, travellers, created date; Save as PDF and close at top right); one dark verdict card (the records-only verdict first, then Roma's verdict in plain words with its reason and a Fits / Needs adjustment / Can't say chip; "How Roma decided" opens the signals and the verdict with web estimates); three figures (estimated cost, free money by the month after other goals, red when negative, extra saving needed a month); numbered ways to make it fit (`changes` now title and one line; older plans' sentences still read); a cost breakdown whose rows open to their prices, subjects, links and dropped counts (a line with no estimate says why unopened); data sources and assumptions behind "View data sources"; sticky footer with Close and "Create travel goal" / "Create goal". The PDF prints the same layout with every row open. The projection's figures are stored as `verdicts.figures` (optional). Figure check: a number the person typed in their own questions (current and recent, not earlier answers) is never refused, with lakh and crore read either way ("12 lakh" lets 1200000 through, and back). | No migration (nested optional keys). |
| **2026-11-09** | Roma page redesign (owner, references in `docs/design/roma`): each turn is a card (the question in a dark bubble, Roma's reply beside her mark, "Checked against your records"); a plan's reply is a summary card only (status chip, headline, estimated cost, lines with an estimate, Open the plan), the stored answer text is unchanged but not shown for a plan; an answer's figures are a table with the period and sources under it; the question box is a card with the primary button; past conversations are cards with a type marker (Question, Travel plan, Purchase plan, from the kind of any plan the conversation holds) and the date. | No migration. The list reads only `plan->>kind`, never the plan. |
| **2026-11-09** | Plan estimates (owner): the headline estimated cost is the median, each line's middle price scaled (halfway between the two middle ones for an even count), added up, with the buffer on that; the range sits in the caption; stored as `median` on each amount (optional; older plans show their range). Every plan figure on screen and in the PDF is in whole units (paise on a web estimate is false precision); the checked total is rounded up to whole units; the verdict still checks the higher end. Roma page header: "Ask Roma" with a Ready / Off chip and "Your intelligent finance analyst, grounded in your records."; conversation column 26rem. | No migration (nested optional key). |
| **2026-11-09** | Plan verdict safety (owner, after a false "Fits" on a ₹30 lakh car checked at ₹30,500): purchase prices have plausible ranges like trip lines (bike ₹30,000 to ₹15,00,000; car ₹2,00,000 to ₹2,00,00,000; house ₹5,00,000 to ₹50,00,00,000), outside dropped as misreads and stated in the assumptions; the verdict always checks the higher end, also for minimums ("from" prices), and so does Create goal's prefill; the headline stays the median. A line whose highest price is more than 5 times its lowest says "Prices found vary widely; treat this as rough". | No migration. |
| **2026-11-09** | Purchase plans suggest models (owner-approved 8-point plan, built): a bike or car asked for without a make gets a shortlist; make and model stay behind "I already know the model". Intake: main use (city commute, touring, family, first vehicle; read from the question when it says), budget or skipped (then free money by the month after other goals, plus savings toward a matching goal and any trade-in), month, trade-in. Two fixed-template lookups (by use; by price band entry-level / mid-range / premium from the budget, edges bike ₹1,20,000 / ₹2,50,000, car ₹8,00,000 / ₹20,00,000), never a budget figure. Candidates in code (`plan/candidates.ts`): a `VEHICLE_CATALOGUE` make and model with the first rupee price on its own card (never a neighbour's), names blanked before reading prices, EMIs skipped, the purchase plausible range applied to both ends; kept when the lower price is within the budget; only the card's facts (cc, kmpl, EV range, fuel, seats, body word, "ex-showroom" when written). The model picks up to 6 ids by use; a fit per model on its higher price less trade-in; one verdict for the list. Modal: candidate cards (name, price, descriptor, fit, source chip and link, "Listed on ‹site›, not Roma's recommendation"), "Pick this model" runs the usual model plan; a shortlist has no cost lines and no Create goal. Live measurement before the UI (2 queries): bikes 46 of 52 named models with a usable price, cars 48 of 80 (1 dropped as implausible). | Migration `20261109180000_plan_candidates.sql`: `candidates` joins the `ai_messages_plan_shape` key list (20261107180000 is on dev and prod and is not edited). |
| **2026-11-10** | Shortlist and cap fixes after a dev test (owner): (1) a budget in the question ("under 12 lakh", "below ₹8.5 lakh", "15 lakh budget") is read exactly in code and shown in the budget field ("Read from your question as ₹12,00,000"), as are a month, nights and travellers read from the question, each editable; (2) the budget is applied before the 12-model offer cap; records that leave nothing free keep no budget (every model listed, each with its fit; band entry-level); (3) when no lookup could run (day's or month's allowance used up, lookups off, or records only by choice) the plan stores `verdicts.webOff` and the verdict, figure cards and chat summary say so and when it resets, for trip and purchase plans; (4) the intake reads the lookups left (`roma_search_remaining`) before the form and, when a plan's can't all run (a trip up to 8, a bike or car 2), says so and when they reset, offering "Continue from my records only" (`recordsOnly` on the request: no web session). | Migration `20261110120000_roma_search_remaining.sql`: a read-only, signed-in-only function with roma_search_begin's switches and caps; returns the caller's credits left and whether the day or the month limits them. |
| **2026-11-10** | 10.6 no misattribution (owner): words are never shown beside an official name that didn't write them. Official text is ingested only where the publisher's terms permit reuse, and cited "From ‹publisher›" with its source URL; otherwise a FinCreador explainer, publisher FinCreador with an own-content kind, shown as "FinCreador explainer, based on ‹publisher›", the official page only as "read more". Each document records its reuse terms and when they were checked; anything whose terms can't be confirmed is not ingested. Enforced by a check constraint on `knowledge_documents` (`20261111120000_knowledge_base.sql`). | A reader must never mistake our wording for a regulator's. |
| **2026-11-10** | 10.6 content scope (owner): evergreen concepts (compounding, emergency funds, budgeting, SIP and mutual fund mechanics, EMI and loan maths, diversification, risk and return, insurance cover sizing, credit scores) plus figures that change only once a year with the Union Budget (income tax slabs, 80C and similar limits). Nothing that moves more often: no repo rate, small savings rates or FD rates. About 20 documents for the soft launch. | A once-a-year refresh can keep it right; faster-moving figures would go stale silently. |
| **2026-11-10** | 10.6 freshness (owner): every document that depends on a financial year records it, and Roma states it ("for FY 2026-27"). When the year is older than the person's current financial year, code shows that the figure may be out of date instead of citing it as current. The refresh is a manual annual item after the Union Budget (around April) in `docs/quarterly-list-refresh.md`. | A missed refresh is visible on screen, not silent. |
| **2026-11-13** | 10.6 links (owner): a `source_url` or `read_more_url` is a link, so the publisher's hyperlinking policy applies as well as its reuse terms. RBI: home page only, after a written notice, until RBI permits deep links (pre-launch item); AMFI: home page only; SEBI, IRDAI, EPFO: direct links. The Income Tax Department's sites and indiabudget.gov.in require prior permission for any link, so no tax document is written until a source allows it. Terms and the RBI notice: `docs/knowledge-base-links.md`. | Linking without a publisher's permission breaks their terms just as copying would. |
| **2026-11-13** | 10.6 embeddings belong to a question (owner): a signed-in call to the embed function names the caller's own open `roma_usage` question, and `roma_knowledge_embed` allows at most 3 per question, with the kill switch on; the question already passed the caps and daily limit. Needs migration `20261113120000_knowledge_embed.sql` (a counter column and one function). The ingestion script's service-role batches are unaffected. | The embed function can't be called outside Roma's limits. |
| **2026-11-13** | 10.6 own explainers (owner): short, worked examples with the arithmetic checked, how things work without recommending any product; all stay draft until the owner has read them. | Our words carry our name, so they get the owner's read-through. |
| **2026-11-13** | 10.6 link pending (owner): where a publisher needs prior permission for any link (the Income Tax Department), an own explainer names it in plain text with no link: `link_permission_pending` true exactly when `read_more_url` is null, never on official text (relaxed attribution check in `20261113120000_knowledge_embed.sql`, returned by `match_knowledge_chunks`). Shown as "FinCreador explainer, based on ‹publisher› material. Link pending the department's permission." Tax figures come only from the department's own pages for tax year 2026-27 under the Income-tax Act, 2025; a figure that can't be read there is not written. | No link we aren't allowed to give, and no figure we haven't seen on the source. |
| **2026-11-13** | 10.6 IRDAI health (owner): IRDAI's consumer health page predates the 2024 Master Circular on Health Insurance Business, so it is not ingested; an own explainer of the current rules, linked to irdai.gov.in, replaces it. | Official text that is out of date is still out of date. |
| **2026-11-14** | 10.6c routing and answers (owner): each question is routed in code to records, knowledge, both or neither, and gets only that route's tools; unclear questions go to both, never to neither; neither is for greetings and small talk only. A general answer is shown only when it cites retrieved passages (else "I don't have vetted material on this", never general knowledge); a mixed question with nothing above the floor keeps its records part plus one code-built line. The model cites passage ids only; code builds each citation (title, "FinCreador explainer, based on ‹publisher›" or "From ‹publisher›", a link only when `read_more_url` exists, the FY and an out-of-date notice) and shows the passage itself, because the figure check can't catch a right number attached to the wrong thing. Numbers in cited passages count as verified, others are refused. Every answer that uses the knowledge base ends with "General information, not personal advice." Off unless `KNOWLEDGE_ENABLED=true`. | General answers come only from vetted text, and the reader can check it. |
| **2026-11-14** | 10.6c evaluation (owner): through the real path, the embed function and `match_knowledge_chunks` at each floor; the service role can't call that function, so the script signs in as a dev test user (no migration). Drafts are skipped unless `--include-drafts`, which ranks them in the script. Three questions must find nothing. A knowledge answer with 4 of the longest passages is estimated (3 characters a token) at about 1.7k then 3.5k input tokens (5.4k then 7.2k with every tool offered), under the 16k per call the $0.01 reserve is sized for (`scripts/knowledge-cost.test.ts`). | The floor is measured, not guessed, and no cap is raised. |
| **2026-11-14** | 10.6e tax estimate (owner): salary income of a resident individual, tax year 2026-27, both regimes, worked out in packages/domain from the approved regime documents only (a value they don't state is not filled from memory); order: standard deduction (never above the salary) → taxable income (never below zero) → slab tax → rebate and the new regime's relief above ₹12,00,000 → surcharge and marginal relief → 4% cess on tax plus surcharge; exact integer arithmetic, a figure that isn't a whole rupee shown to the nearest rupee with a line saying the result is an estimate so rounded (owner confirmed; the Act's rounding rules are not added, since the documents don't state them). Salary from the records (only when asked): income entries in the Salary category for the last 12 complete months, used only when all 12 months have one, with the months found in the assumption line; none, or fewer months, gets a code-built line saying what was found and asking for the annual gross salary. The model passes amounts as the person wrote them and code finds each in their own words ("14.15 lakh", "14 lpa", "1.2 crore", "1.2 lakh a month" × 12); one salary figure, in-hand or CTC, is taken as annual gross salary; age under 60 unless given; deductions as typed, limits not checked; the card says which regime is lower and by how much, never which to choose; labelled "Tax year 2026-27", with the out-of-date notice once it has ended. Capital gains, business or freelance income, rental income, other tax years and non-residents get a code-built "not covered" line and no figure. | A tax figure is worked out in tested code from vetted rates, never by the model. |
| **2026-11-15** | 10.7a rules (owner, from dev): the current month is month 1 (₹95,000 at ₹5,000 a month from November 2026 is May 2028, 19 months). When nothing is free for the goal, "₹X more a month" means ₹X a month going to it (each month's free money counted from zero) and "by a month" asks the full monthly amount, each with the line that the records show nothing free. A negative "free" is never shown as a bare number ("nothing free: short by ₹N a month before this goal"); every amount on the card and in the answer is in whole rupees (amounts needed rounded up). The card shows the answer first (a month, or an amount a month) and its caveat second; the answer is the card plus at most two sentences, "Savings only" once, on the card. A goal check's or what-if's figures and assumptions sit in "How this was worked out", closed by default. | What the person asked, shown first; nothing that reads as a negative saving. |
| **2026-11-15** | 10.7a records too new (owner, from prod): with fewer than 3 complete months, what is free is unknown, not a reason to refuse. "₹X more a month": ₹X a month for this goal, with the month and count. "By a month": the full monthly amount. "Costs more or less": the new target, dated only when the person also gave an amount a month (`monthly`, or the one other amount said "a month"). Caveat: "Your records are too new (N complete months) to show what is free each month; this assumes you set aside the ₹X."; the "As it is" column reads "too early to say" (the Cost row keeps the goal's cost); loans, dues and other goals are not taken off and no figure from the records is shown. "Saving less" and the plain goal check stay "Too early to say". | The arithmetic doesn't need the records; every soft-launch tester starts with under 3 months. |
| **2026-11-15** | 10.7a cards kept (owner): `ai_messages.card` (jsonb, fail-closed checks like `tax`) holds a goal check's, trip check's or what-if's card with its figures table; one card per turn (a turn with several checks keeps its text only). Written by `roma_record_turn` (`p_card`, default null), checked with Zod before writing and before showing. Turns recorded before the migration show text only. | A reopened conversation shows what was shown. |
| **2026-11-15** | 10.7 scope (owner): only 10.7a, a "what if" for one named goal (save more or less a month, the monthly amount needed by a date, the goal costing more or less), is built now. Allocation between goals, prepay-or-invest and anything naming products are deferred until after soft-launch feedback. | Those answers come close to personal advice; a regulatory check comes first. |
| **2026-11-15** | 10.6d floor 0.85 (owner, measured on dev after re-ingesting at 8bbdda2, searched as the app searches: the model's query merged with the words as typed): original questions 15/15 and loose questions 20/20 hit@1 at both 0.82 and 0.85. At 0.82 two Bitcoin questions found passages (0.841, 0.842) once the model rewrote them as "cryptocurrency investing risks"; at 0.85 all 6 off-topic questions are handled and all 3 pure off-topic ones find nothing. Weakest real top hit 0.868. `KNOWLEDGE_MIN_SIMILARITY` defaults to 0.85. The no-product-picks rule also catches Hinglish buying words ("kharidu", "kharidna", "lu kya", "lena chahiye", "kaun sa … best") with a product, and any coin by name with a buying, selling or price word. | The highest floor that keeps every real question found and every off-topic one refused. |
| **2026-11-15** | 10.6d retrieval (owner, from the dev evaluation at c5a5e69: loose questions 4/10 hit@1 at 0.82): `knowledge_search` takes a short plain-English `query` written by the model (abbreviations written out, Hinglish translated); code searches with it and with the person's own words (amounts taken out, embedded once per question), each passage at its best similarity, within the 3 embeddings a question allows. A query holding an amount, or a name or other text the records tools returned, is not sent; the person's words are searched alone. Each document may carry `also_known_as`, embedded with every passage, never shown. Passages under 300 characters are re-split with a neighbour; a chunking version in each hash makes the next ingestion re-embed everything. Common Hinglish question words route to the knowledge base (with first-person Hinglish to the records too). Off-topic questions count as handled when nothing is found or the no-product-picks rule catches them, reported apart; pure off-topic ones must find nothing. The evaluation reports 20 loose and 6 off-topic questions as typed and, with `--model-query` (the owner's run, the real model through the app's adapter, knowledge_search the only tool), with the model's query. | Loosely worded and Hinglish questions find their document without lowering the floor. |
| **2026-11-15** | 10.6d sources kept with the turn (owner): `ai_messages.citations` and `ai_messages.tax` (jsonb, checks fail closed, mirroring `plan`), written only by `roma_record_turn` with two optional arguments, sent only when non-null so a database without the migration still records other turns. The app checks both with Zod before writing and before showing (`lib/ai/stored-sources.ts`); a value that fails is left out, never the turn. "Out of date" is not stored but worked out as of the person's today when shown. Size: the worst case (3 searches × 4 passages of 1,200 characters) fits 32 KB as plain text; passages of multi-byte text are cut, marked "…", until they fit, so a turn never fails on size. At most 4 passages a document are kept. | A reopened answer shows what it was based on, as it was shown. |
| **2026-11-14** | 10.6d answers (owner): a tax estimate whose card is shown gets the chip "Calculated from the tax rules" (beside "From the knowledge base" when passages are cited; no card, no chip). The progress line says "Roma is checking your records…" only when records tools are offered (a plan, or the records or both route, routed in the browser as on the server), otherwise "Roma is working…". `KNOWLEDGE_MIN_SIMILARITY` defaults to 0.82; of the passages above the floor only those within 0.05 of the top one are kept (at most 4). A product pick (which specific fund, scheme, stock, policy or coin to buy, or what gives the best returns; kinds of product and emergency or provident funds excluded), detected in code, is routed to the knowledge base only and answered with the code-built line "I don't recommend specific funds, schemes, stocks, policies or coins, or say which will give the best returns.", followed by the general explanation only when it cites passages. The evaluation reports 10 loosely worded questions apart from the original ones; 3 tax-calculation phrasings are checked to route to `tax_estimate` by the unit tests. | Labels and progress say what ran; no product is ever picked for the person. |
| **2026-11-14** | 10.6c answer labels (owner, from dev): "General information, not personal advice." is added by code once and removed wherever the model writes it. The chip over an answer follows the tools that actually ran: "From your records", "From the knowledge base", or both, none for small talk (replaces "Checked against your records"). The note under the question box: "Informational only, not financial advice. Figures come from your own records or the cited source." | A label never claims a check that didn't run. |
| **2026-11-16** | 9e opening moves (owner): moving an account's opening back to add a statement's earlier payments keeps the balance today and on every date from the old opening date (the opening amount absorbs the net, including entries the old date left out; checked inside the function against `account_balances_at`); a negative opening stays refused for cash and other accounts (a bank can be overdrawn); a transfer whose other account opens later is left out and named, not moved with it; Roma leaves out every entry dated before its account's original opening date (earliest `old_opening_date`) from the savings rate, income versus expenses, goal projection and what-if, done in the API without SQL changes. | Earlier history can be added without changing today's balances or Roma's results. |
| **2026-11-16** | 9e decisions (owner): consent for payee names is its own column (`import_payees_ok_at`), set only through `set_import_payees_consent`, independent of Roma; import calls go through Roma's kill switch and monthly caps without becoming Roma requests (separate ledger, so Roma's search, embed and record-turn functions refuse them); Paytm and PhonePe statements don't list self transfers, Google Pay does; Google Pay is the fourth layout; possible duplicates within a day either side; PhonePe Bill paid is Utilities & bills when no better rule matches; statement headers (name, phone, email) are never stored, sent or shown in a diagnostic. Implementation choices: the rename is a function (`rename_default_expense_categories`, no client access) run once by the migration so pgTAP can test it; the card and bank reviews find the catch-all category by icon other, not by name. | Default category names can change without breaking imports; UPI imports are idempotent by reference; nothing about a statement leaves the device except, with consent, cleaned payee names. |
| **2026-11-21** | Owner review of the Income page and Overview: the Income page is four cards, from 1280px a 2×2 grid (Total balance chart, Your accounts table; Income by source chart, Income sources table; Upcoming below). Accounts sorted largest balance first; the Total balance chart shows the 5 largest with Show all, the accounts table always lists every account (Total available counts all). Account balances, their total and Total balance always show two decimals (₹1,33,390.00); chart labels, income amounts and repeat rates are whole rupees, rounded half away from zero in integer maths (`formatMoneyWhole`), so a sum of rounded rows can differ from a rounded total by a rupee. Repeats read "₹1,49,990 / month" (`RATE_PER`) on one line, under the date in one Received column so the sources table fits the half-width card at 1280px. No Note column (the note sits under the source name). Table rows alternate canvas/white starting with canvas; chart rows alternate too, the largest amount's row mint (restored after the owner's prod check). Review screenshots in docs/design come from the seeded CI demo user only. The Get started card is removed from the Overview with its loader and Hide action; `getting_started_status`, `profiles.getting_started_dismissed_at` and `upi_imports` stay in the database, unused, until a later migration (no migration now). | Owner's layout from a reference picture; Get started not wanted. |
| **2026-11-21** | Income page redesign (owner): Accounts and Income by source, each a bar chart above a table (cards at ≤640px). Accounts: one bar colour, "Not in total" (other currency) grey with no bar on the rupee axis and excluded from the chart total and Total available; archived accounts not charted; negative balances draw left of zero; Total available always shown. Income: This month (default) / This year (calendar year, as the old "Income this year" card) / All time; All time is rendered by the server only on request (`?period=all`, entries read in 1,000-row pages); top 6 sources keep their own colour, the rest are one grey "Other"; Note is the newest note in the period, Repeats comes from linked recurring rules else "One-off". The summary cards went: Income this year is the This year tab, Money in banks and Cash in hand are subtotal lines under the Accounts table (the "n accounts" dialog stays), the Rental income card (two totals only) is the Rental income row. Three chart tokens added (chartBlue, chartAmber, chartTeal). | Simpler page, one pattern for both sections; every figure is computed on the server with exact integer maths, the browser only switches between ready views. |
| **2026-11-20** | Balance feedback (owner, tester feedback "after adding an expense I don't feel the change"): after an expense, income, refund or transfer is saved, a card shows each money account it moved (bank, cash, other; not cards or loans), before → after, counting to the new value, and the change, for about 3 seconds. "After" is read once from `account_balances` after the write is confirmed; "before" = after − this save's effect (new version − replaced version for an edit), in integer minor units, by the view's posting rule (`postedActivity`). A failed read shows the plain "Saved" toast. Screen readers hear one line; reduced motion shows the figures at once. Total available (Overview "Money left", Income) counts from the last figure shown in this tab (memory only). UPI import keeps its own summary. | The figures stay the server's; nothing is calculated from browser state. |
| **2026-11-20** | Tour and Get started (owner): `profiles.tour_done_at` and `getting_started_dismissed_at`, set by the database's now() through a trigger (null allowed: Replay the tour); profiles existing at migration time count the tour as done. First sign-in shows a welcome (Take the tour / Skip for now; Escape skips; Replay in Settings opens it again); the tour is one step for + Add, then one per main nav item in nav order (desktop: the 9 sidebar items; phones: the 4 tabs and More), no page navigation. It points at shell elements present on every page; a step whose element isn't on screen is skipped; on desktop the card sits beside the item with an arrow, on phones it is a card above the tab bar; the highlight ring is kept inside the window. Get started ticks from `getting_started_status()`: a money account (archived counts; adding the UPI Lite account during an import also ticks it), a live expense, a `upi_imports` row (one per UPI import that saved at least one entry; imported entries can't otherwise be told apart), an `ai_messages` row. It is never hidden automatically: Hide (top-right) sets the dismissed time; each row links to where you do it and ticked rows stay. | Follows the person across devices; a later deleted entry can't bring the card back. |
| **2026-11-20** | Welcome carousel (owner: "the welcome is too thin"): seven slides (Overview, accounts, tracking and UPI import, investments, loans, goals, Roma), Skip on each, swipe on phones, arrows and Escape on keyboards, no animation with reduced motion; only the current and next pictures load. Copy checked against the app: UPI import suggests a category for each payment (reviewed before saving), Investments holds shares, mutual funds, ETFs and fixed deposits (no "other investments"), and goal examples are a trip, a car or a home (no emergency-fund type). Pictures are 3D-style scenes drawn in HTML/CSS from the brand tokens with a made-up demo person (`scripts/onboarding/scenes.ts`), rendered by `node scripts/capture-onboarding.ts` to WebP under 100 KB (desktop 1200×750, phone 780×780) in `apps/web/public/onboarding/`; not screenshots of the running app, which would need a local database. Re-run the script when a scene or the tokens change. Finishing or skipping now refreshes the layout, so Replay works more than once in a visit. | A fuller first impression without claiming features the app doesn't have. |
| **2026-11-20** | Welcome on every sign-in (owner review): each successful sign-in (password, sign-up with an immediate session, the auth callback for Google, email confirmation and magic links; not a password reset or an email change) sets an httpOnly `fc_welcome` cookie (SameSite=Lax, path /, 1 hour, no personal data). The app layout shows the welcome, from its own Suspense boundary, while the cookie is present and `profiles.welcome_hidden_at` is null; every way of closing it calls a server action that clears the cookie and, with "Don't show this again" ticked, sets `welcome_hidden_at` (database time); unticked never un-hides. Sign-out clears the cookie. Settings → "Show the welcome when I sign in" sets or clears it; Replay the tour opens slide 1 in the page without saving anything. Migration `20261120200000_welcome_hidden.sql` renames `tour_done_at` to `welcome_hidden_at` (grant, trigger column list and comment follow; trigger function recreated) and sets it to null for everyone; `20261120120000` is not edited. `database.types.ts` was edited by hand for the rename until the owner regenerates it. | The welcome is a reminder of what the app does, not a one-time tour; opting out is the person's choice and follows them across devices. |
| **2026-11-20** | Session isolation (owner, security): sign-in, sign-up with an immediate session and a password reset end in a full page load (the server action returns `redirectTo`; the form calls `window.location.assign`), and Sign out is a plain form post to the route handler `/auth/sign-out` (same-site origin only, 303 to the sign-in page; it also clears the welcome cookie, as the idle sign-out now does). Email links and Google already land on `/auth/callback` with a full page load. Found when the welcome didn't show after sign-out and sign-in in one tab: with `cacheComponents` and `partialPrefetching`, a server-action redirect is a client router navigation that reused the cached app layout from the previous session. E2E: a second person signing in on the same tab never sees the first person's name or figures. | Another person can sign in on the same tab; nothing of the previous session may be reused. |
| **2026-11-22** | Signed-in visitors on /sign-in and /sign-up (owner): a "Continue as" card instead of a silent redirect (initials, display name, email masked as first letter + ••• + domain), decided on the server (`SignedInGate`; the loading state is a skeleton, never the form). "Continue to FinCreador" is a plain link to Overview (`OVERVIEW_HREF`) and is not a sign-in (no welcome cookie). "Not you? Sign out" posts to `/auth/sign-out` with `to` (only /sign-in or /sign-up allowed) and comes back to that page signed out. `/forgot-password` still redirects signed-in users; `/update-password`, `/auth/callback` and the `/?code=` handoff are unchanged (unit-tested). Google sign-in passes `prompt=select_account`. The FinCreador website URL lives only in `apps/web/lib/site.ts`. |
| **2026-11-22** | Deep links under cacheComponents (12a-1): visited pages stay mounted but hidden (React Activity) and still re-render with the current URL, so a page must never act on search params while rendering. `?add=` is consumed in an Effect (Effects don't run while hidden), only when the real URL is that page, and removed with replaceState; dialog types live in state, never in the URL. | A hidden Income page read the Transactions URL's `?add=income` (written by a type switch) and opened Add income on its own. |
| **2026-11-22** | Save dialogs close only after the refreshed page is on screen (12a-1): the save runs in a transition (`useSaveTransition`); the close, toast or form error run once it ends. Applied to Goals (goal, saved amount, archive, delete) and Investments (holding, fixed deposit, confirm dialogs). | Closing after the action returned but before the revalidated render flashed the empty state or an old total for ~2 s. Other forms with the same pattern are listed in PR #81 for a later step. |
| **2026-11-22** | Overview summary cards (Income this month, Spent this month, Net cash flow) show whole rupees (`formatMoneyWhole`); Money left is a balance and keeps exact paise. The savings-rate change is "nothing to compare" when either period has no income or last period's rate was negative (12a-1). | One rule for the summary figures; a points change from a negative rate (e.g. −200% → 41.8%, "+241.8 pts") means nothing. |
| **2026-11-22** | Every save dialog closes, and every quick action toasts, only once the refreshed page is on screen (12a-1b): `useSaveTransition` now covers budgets, loans, cards, borrowings, statutory dues, recurring and transactions, plus Restore / Undo skip. Forms built on `useActionState` (Income: account, cash, income, source, void; Settings: expense categories) already commit their result with the refreshed page and are unchanged; their row-level Restore buttons toast from the handler because the row unmounts. | One behaviour for every save; no dialog closes over stale figures. |
| **2026-11-22** | Overview Net cash flow is the shown (whole-rupee) Income minus the shown Spent (`displayedNetWhole`, `packages/domain`), so the three figures always add up on screen; its colour follows that figure. Exact values stay everywhere else (Reports, exports, savings rate). (12a-1b) | ₹100.50 income and ₹50.49 spent showed ₹101, ₹50 and +₹50; now +₹51. |
| **2026-11-22** | Phone sheets (12a-2): below md the shared dialog is a bottom sheet inside the visual viewport (what the keyboard leaves), with a scrolling body and sticky action rows; every phone class is `max-md:` and the body wrapper is `md:contents`, so desktop dialogs render as before. Phone sizes use exact px (`h-[44px]`, `text-[16px]`) because the root font is 14px (Tailwind's `h-11` is 38.5px and `text-base` 14px here). | Save stays reachable above the keyboard without changing desktop; inputs at 16px stop iOS zooming on focus. |
| **2026-11-22** | Transactions search (12a-3): a search (`?q=`) defaults to a new "All time" period (`ALL_TIME_RANGE`, 1900-01-01 to 9999-12-31) unless `?period=` says otherwise; the URL writes `period` only when it differs from that default (`defaultPeriod`). The page then shows a results header, hides Upcoming and folds the filters; totals are the database's for the same filters, so they cover the matches only. Clearing the search goes back to This month. Mobile Activity gets "All time" in its period list; its search still starts at This month. | A search that only looked at This month missed most matches, and the full page buried the results under Upcoming and the filters. |
| **2026-11-22** | Phone tables (12a-3): wide tables (Reports, Investments) use one shared `ScrollTable` that scrolls inside its own labelled, focusable box with the first column pinned below md; the Loans schedule becomes stacked rows below md (the table stays from md up). Only `md` (761px) and `lg` (1100px) exist, so "below 1024px" for Roma is implemented as below lg. | One pattern for wide tables; the page never scrolls sideways. |
| **2026-11-22** | Sprint 12b (owner): installable PWA with a read-only offline view only. Offline saving (queue, sync, conflicts) moves to the next release, keeping its acceptance criteria. Sprint 12 runs before Sprint 11; roadmap weeks relabelled. | Offline writes need idempotent sync and conflict handling across clients; a read-only view gives value now without any risk of unsynced data looking saved. |
| **2026-11-22** | Service worker (12b): hand-written, no PWA library. Registered only in production builds, as `/sw.js?v=<build id>` (`NEXT_PUBLIC_APP_VERSION` from next.config: the Vercel commit SHA or the build time), so each deploy gets its own caches. It precaches only `/offline`, its fonts and the icons, and caches `/_next/static/*` on first use; navigations, RSC payloads, `/api/`, `/auth/` and other origins are never cached. A waiting version activates only from "Update available · Reload". Kill switch: `public/sw-kill-switch.js` plus `SERVICE_WORKER_ENABLED = false` (docs/deployment.md 4d). Playwright blocks service workers except in `e2e/pwa.spec.ts`. | A library would add a build plugin for four rules; hashed names are never hard-coded, and no authenticated page or data can be served from a cache. |
| **2026-11-22** | Offline view (12b): one IndexedDB snapshot per device of figures the server already formats (`/api/offline-snapshot`, no-store, same user only), shown read-only on the static `/offline` page only while offline and only if under 7 days old. Wiped on sign-out (before the form posts), on the idle sign-out, on every auth page load, and when another user's app loads. Refreshed on each page load (at most every 15 s) and after each success toast (a confirmed save). | Read-only means no sync or conflicts; nothing is added up on the device; another person on a shared device never sees the previous user's figures. |
| **2026-11-22** | Offline saving guard (12b): `<Button type="submit">` is disabled while `navigator.onLine` is false, stays focusable and names the reason ("You’re offline · Saving is paused"); the app shows the same banner. `Button` is now a client component; `buttonVariants` moved to `components/ui/button-variants.ts` for server components. | One place covers every Save and Add; nothing unsaved can look saved. |
| **2026-11-22** | Offline sign-out (12b, owner): Sign out and the idle sign-out work offline. `components/pwa/sign-out-guard.tsx` (every sign-out form) and the idle guard call `signOutOffline` (`lib/pwa/offline-sign-out.ts`): delete the snapshot and every cache except the precache (the offline page, fonts, icons: no personal data, kept so that page can show), clear the `sb-…-auth-token` cookies (not httpOnly in @supabase/ssr), then show `/offline?signed-out=1`. The access token waits in that tab's sessionStorage; the sign-in page revokes it with Auth `logout?scope=local` once online. | A device must be able to sign out without a connection. Scope "local" so a new sign-in on the same device is never revoked by the late call; if the tab closes first or the token expires, the server session ends at its own expiry. |
| **2026-11-22** | Hidden pages (12a-4): a visited page stays mounted but hidden, re-renders with the current URL and data, and runs its Effects again when shown. So nothing may react to the address unless the real path is its own (Roma checks `usePathname() === "/roma"`, like `useAddDeepLink`), and a one-off Effect must remember it ran (`useCountUp` never replays a finished count; a count cut short carries on from the figure shown). Shell components (topbar, tab bar, idle guard, welcome, tour, notice toast) live in layouts and are never hidden. | Roma lost its draft and live answer after a search on Transactions; Total available replayed its count on every return. |
| **2026-11-22** | Search results (12a-4): while searching, the matches' totals are one line in the results header ("N results for “q” · ₹X spent · ₹Y received · period"); the summary cards and totals note show only without a search. Search is labelled "Search transactions…" everywhere, since it covers nothing else. CI runs on push to `main` with the same jobs as PRs. | The cards pushed the results below the fold on phones and repeated what the header can say in a line. |
| **2026-11-22** | Mobile app design approved (owner, open to change): five tabs (Home · Activity · ＋ · Plan · Roma), the screens and the design system in `docs/design-spec.md` section 5, which replaces the earlier Expo note. Reference mockups: Claude design canvas "FinCreador Mobile App Design" (owner has the link). | One agreed target for the native app before any screen is built. |
| **2026-11-22** | Native-app plan (owner): 12c builds the design system in the Expo app; 13a navigation shell and Home, 13b Add and Activity, 13c Plan, 13d Roma, 13e test builds only (EAS; iOS TestFlight through a friend's Apple developer team account; Android internal testing). The security and release sprint is renumbered Sprint 14; public store submission comes at its end and depends on it. Google Play's $25 account when the app is complete. | Test on real phones early; submit to the stores only once security and the App Store requirements are done. |
| **2026-11-22** | iOS publisher (owner): iOS builds are published through a friend's Apple developer account; the Privacy Policy will name that publisher. | The owner has no Apple developer account of their own yet. |
| **2026-11-23** | Mobile tokens (12c): `packages/design-tokens` gains a `mobile` object (colours, five category tints, type scale, radii, card spacing, 44px tap target, scrim) built from the existing palette; Forest = `nav`, Lime = `accent`, Money in = `successFill` #20805A, new `warning` #C2412D and `tintGrey` #F0F3F1. No existing value changes, so web only gains `--fc-color-warning` and `--fc-color-tint-grey`. Contrast tests cover the new pairs (Money in 4.5:1 on canvas, Warning 4.8:1). | One source for both clients without touching web's look; mobile reads names from the approved design. |
| **2026-11-23** | Design-system preview (12c, owner): development builds only and absent from production bundles, not just redirected. The route file `app/dev/design-system.tsx` requires the preview module only inside `if (__DEV__)`, which Metro removes from production builds; the root stack also guards the route with `Stack.Protected guard={__DEV__}`. CI fails if the preview's marker string appears in the production iOS/Android bundles, with a positive control on the development web export. | Expo Router bundles every file under `app/`, so the screen's code is kept out at build time; the control stops a renamed marker from passing silently. |
| **2026-11-23** | Mobile accessibility props (12c): components set `accessibilityRole` and `accessibilityLabel`, and use React Native's `aria-*` props for state and value (`aria-selected`, `aria-checked`, `aria-disabled`, `aria-busy`, `aria-value*`) instead of `accessibilityState`/`accessibilityValue`. Small controls (36px) get `hitSlop` to 44px; signed amounts carry a + or − and a spoken "Money in/out" label. | `aria-*` works on iOS, Android and react-native-web alike; react-native-web ignores `accessibilityState`, so the web check could not see selection. |
| **2026-11-23** | Expo web (12c): `react-native-web` and `react-dom` are installed only so CI can render the preview at 390px with Playwright (a development web export served statically). Expo web is not a product platform; phone web stays the Next.js app. `lib/crypto-polyfill.ts` patches an existing crypto object in place and assigns `globalThis.crypto` only when `crypto?.getRandomValues` is missing, so a partial crypto object still gets the polyfill (browsers' `window.crypto` is read-only). | Screenshots and a render check of every component in CI without a device. |
| **2026-11-23** | Hermes Intl (12c review): shared formatting never depends on `Intl.NumberFormat#formatToParts` (absent on iOS Hermes; it crashed the preview on iPhone), `DateTimeFormat#formatToParts` date parts (iOS Hermes returns one literal part) or `signDisplay`. `packages/domain/src/currency.ts` holds the ISO digit table, a currency→symbol table (INR → ₹) and lakh grouping; `formatMoney` adds the sign itself and falls back to string formatting when Intl is missing or does not group en-IN as 12,34,567; `localDateInTimeZone` parses the formatted text when parts are missing. Tests imitate those engines in Node. DM Sans and Manrope both contain ₹ (checked from the font files in a test), so amounts keep DM Sans. | CI runs Node and Chrome, which have full Intl; only a real phone showed the gap. |

## Sprint 7 Investments: market data decisions

Mutual funds: AMFI's free daily NAV text file (scheme code, ISINs, name, NAV, date). NAV has 4 decimals and units are fractional, so prices and units need a finer stored scale than paise, with one rounding rule in `packages/domain`, decided at SQL review. Stocks: NSE/BSE end-of-day files and security lists are candidates; redistribution terms unverified, so check before any commercial use (licensed vendor API at the Pro stage); no scraping. Shared read-only instrument and price tables; a scheduled job (`pg_cron` + Edge Function, service role key only in Supabase secrets; verify `pg_cron` on Free) refreshes after market close; keep only the latest close for all instruments and daily history only for instruments users hold (500 MB limit); show 'closing price on <date>'. Holdings are per user with RLS; valuation and gain/loss follow CLAUDE.md.

# 1. Executive summary

FinCreador is a personal finance platform for recording daily expenses
and income, understanding cash flow, tracking investments, planning
future expenses, and receiving reminders and insights. Build the
everyday money-tracking core first, then add planning, portfolio
management, AI, notifications, and production hardening.

- Track expenses and income by day, week, month, year, and custom date
  range.

- Manage salary, rent, freelance/business income, cash, bank accounts,
  and other sources.

- Plan goals such as travel, a car, a bike, a home, and an emergency
  fund.

- Track shares, mutual funds, ETFs, deposits, liabilities, and net
  worth.

- Offer optional AI explanations based on verified user data.

- Send configurable reminders, including an optional 10 PM expense
  reminder.

# 2. Recommended technical baseline

| **Area** | **Recommendation** |
|----|----|
| **Web** | Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui |
| **Mobile** | React Native with Expo for Android and iOS |
| **Backend** | Supabase, PostgreSQL, Supabase Auth, server-side functions |
| **Security** | Row Level Security (RLS), server-side validation, secret management |
| **AI** | Server-side provider abstraction; code calculates, AI explains |
| **Notifications** | Scheduled delivery, Expo push, supported web notifications |
| **Quality** | Git branches/PRs, migrations, automated tests, lint, typecheck, build |
| **Hosting** | Vercel Hobby for now. Hobby is non-commercial only; upgrade to Pro (or move hosting) before any paid or commercial launch |
| **CI** | GitHub Actions on pull requests: lint, typecheck, unit tests, build, migrations and pgTAP database tests |
| **Design** | `docs/design-spec.md` and the Figma Make file it references; single token source in `packages/design-tokens` |
| **Scheduling** | Supabase scheduling (`pg_cron`, Edge Functions) for reminders and other scheduled jobs; not Vercel Cron |

Preserve the existing repository and working conventions. Inspect before
restructuring; do not force a new architecture onto working code.

# 3. Sprint roadmap at a glance

Rows are in delivery order: Sprint 12 (phone web, PWA) runs before Sprint 11 (notifications), by the owner's choice.

| **Sprint** | **Timeline** | **Focus** | **Usable outcome** |
|----|----|----|----|
| **1** | Weeks 1–2 | Foundation, authentication & profile | Register/sign in; manage profile. |
| **2** | Weeks 3–4 | Accounts & Income page | Create accounts, record income, see income and balances on the Income page. |
| **3** | Weeks 5–6 | Expense & transaction tracking | Add, edit, search, filter, and review transactions. |
| **4** | Weeks 7–8 | Recurring items | Recurring rules and mark received/paid. |
| **5** | Weeks 9–10 | Dashboard & analytics | View meaningful time-based financial insights. |
| **6** | Weeks 11–12 | Budgets & savings goals | Plan targets and track progress. |
| **7** | Weeks 13–14 | Investment portfolio | Track holdings and manual valuations. |
| **8** | Weeks 15–16 | Loans, liabilities & reports | View liabilities, net worth, and export records. |
| **9** | Weeks 17–18 | Statement import | Import credit card and bank statements and save only the confirmed lines. |
| **10** | Weeks 19–20 | AI financial insights | Get explanations grounded in verified data. |
| **12** | Weeks 21–22 | Phone web, landing, PWA, mobile design system | The web app works on phones; installable PWA; native screens follow a mobile design system. |
| **11** | Weeks 23–24 | Notifications & reminders | Configure reminders and upcoming-payment alerts. |
| **13** | To be set | Native app (13a–13e) | The Expo app on the approved design; test builds on TestFlight and Android internal testing. |
| **14** | To be set | Security, release & store submission | Release candidate ready; App Store requirements met; submitted to the stores. |

# 4. Sprint detail and acceptance criteria

## Sprint 1 — Foundation, authentication and profile

**Weeks 1–2 \| Usable outcome:** A user can create an account, sign in,
and manage their profile.

### Scope and deliverables

- Inspect repository, routes, dependencies, migrations, auth setup, and
  tests before changing anything.

- Set up environments, migration conventions, CI checks, and web/mobile
  application shells.

- Implement email/password, Google OAuth, password recovery, sign-out,
  and session handling.

- Add profile editing, currency, country, and time-zone preferences;
  default to India, INR, Asia/Kolkata.

- Plan Apple sign-in where required by iOS distribution/authentication
  setup.

- Design foundation from `docs/design-spec.md`: tokens, fonts, logo,
  shared primitives (Button, Input, Card, Badge, Toast) and a dev-only
  design review page with clearly labeled demo data.

- App shell: web sidebar, topbar and mobile bottom tab bar; styled auth
  and profile/Settings screens.

### Acceptance criteria

- Sign-up, sign-in, sign-out, and recovery flows work with clear errors.

- Profile changes persist after a fresh login.

- Baseline RLS and server authorization are implemented and tested.

- No service-role or provider secrets appear in client bundles.

- Local setup and test deployment are documented.

- All text is at least 12px.

- Text and background color pairs meet WCAG AA contrast.

- The CI workflow passes on the pull request.

- No demo data appears in real screens.

## Sprint 2 — Accounts and the Income page

**Weeks 3–4 \| Usable outcome:** A user can record where their money is
held, record income into it, and see income and balances on the Income
page.

Scope widened on 2026-10-22 (see the decisions log): income entry, the
transactions table and income sources moved in from Sprints 3 and 4.

### Scope and deliverables

- Accounts: bank (savings or current), cash and other; opening balance
  with an "as of" date; optional institution and last 4 digits;
  currency; create, edit, archive and restore. Archived accounts leave
  the list and totals but stay in history.

- Income sources (income categories) with a type and optional default
  account; default sources for every user; Add source.

- Income entries: amount, date, source, "Received into" account, note;
  idempotent creation; one-way void. The transactions table is designed
  for income, expense and transfer, with only income enabled.

- Income page exactly as in `docs/design/Income*.png`: Income this month,
  Income this year, Bank accounts, Money in banks, Cash in hand, Rental
  income, Income sources (monthly and yearly, linked account), Where your
  money is with Total available. No separate Accounts page.

- Calculations in `packages/domain`, shared by web and mobile. Web first,
  then mobile screens.

### Acceptance criteria

- Account and income flows work for an authenticated user; another user
  can read or change nothing (RLS, tested in pgTAP including the balance
  view).

- Money is stored as integer minor units (`bigint`) with a currency;
  never binary floating point.

- Account balance = opening balance + posted inflows − outflows; Total
  available = sum of active accounts' balances in the profile currency;
  period income is reported separately from balances.

- Month, year and leap-year boundaries are correct in the user's time
  zone (unit tests).

- A double-submitted income is recorded once; voided income drops out of
  balances and totals but stays in history.

- Archived accounts do not corrupt historical income figures.

- Loading, empty, validation and error states are present; no demo data
  in real screens.

### Design deliverables

- Income page, Add income modal, Add bank / cash / other account, Add
  source, account actions and empty states (`docs/design-spec.md` §9).

**Dependencies:** Sprint 1 authentication and database foundation.

## Sprint 3 — Expense and transaction tracking

**Weeks 5–6 \| Usable outcome:** A user can maintain a reliable daily
transaction ledger.

Already delivered in Sprint 2: income entry, the transactions table
(income only) and void. Sprint 3 enables expenses and transfers on the
same table and adds editing with history, search and filters.

### Scope and deliverables

- Add expenses and income with amount, date, category, account, and
  optional note.

- Add transfers between the user’s accounts.

- Support edit, delete/safe reversal, search, date/category/account
  filters, and recent history.

- Build fast-entry forms and default categories such as food, transport,
  rent, utilities, shopping, and health.

### Acceptance criteria

- Transactions can be added, edited, filtered, and found.

- Transfers affect balances but are not counted as income or expenses.

- Amount, account ownership, category, and date are validated
  server-side.

- Duplicate submission and edit behavior are tested.

- Loading, empty, validation, and error states are present.

### Design deliverables

- Add transaction modal (web) and bottom sheet (mobile).

- Transactions list, search and filters.

**Dependencies:** Sprint 2 accounts.

## Sprint 4 — Recurring items

Income sources and the Income page moved into Sprint 2 (2026-10-22).
Sprint 4 keeps recurring rules and mark received/paid; the original list
below is kept for reference.

**Weeks 7–8 \| Usable outcome:** A user can track multiple income
sources and recurring transactions.

### Scope and deliverables

- Support salary, rent, freelance, business, cash, and custom sources.

- Create recurring rules for salary, rent, subscriptions, bills, and
  supported entries.

- Allow items to be marked received/paid and prevent duplicate postings.

- Build an Income page with source history and clearly labeled balances.

### Acceptance criteria

- Multiple income sources can be managed.

- Recurring entries follow schedules without accidental duplicates.

- Period income is distinct from current account/source balance.

- Total Balance definition is documented and tested.

### Design deliverables

- Income page.

**Dependencies:** Sprints 2–3 account and transaction models.

## Sprint 5 — Dashboard and analytics

**Weeks 9–10 \| Usable outcome:** A user can understand finances through
real, date-filtered data.

### Scope and deliverables

- Show total balance, income, expenses, net cash flow, and recent
  transactions.

- Add daily, weekly, monthly, yearly, and custom date-range views.

- Add category spending charts, income-versus-expense trends, and period
  comparisons.

- Provide useful first-run empty states and links to filtered
  transactions.

### Acceptance criteria

- Metrics reconcile to underlying transactions/accounts.

- Date filters handle month/year boundaries and user time zone.

- Dashboard metrics match corresponding reports.

- Charts do not imply data exists when it does not.

- Web MVP can be deployed for controlled user testing.

### Design deliverables

- Dashboard: summary cards, spending chart and budget donut, using real data with empty states.

- Controlled web deployment on Vercel (Hobby) for user testing.

- At the start of Sprint 5, write `docs/deployment.md`: Vercel project setup, environment variables, Supabase auth redirect URLs, and the Hobby non-commercial limit.
- After the first Vercel deployment, verify the auth redirects (email confirmation, password reset, Google, signed-out redirects) stay on the deployment's own domain. If any land on `localhost`, build those redirects from `NEXT_PUBLIC_SITE_URL` instead of the request URL (`app/auth/callback/route.ts`, `lib/supabase/proxy.ts`). The E2E tests run on `localhost:3000` because `next start` builds request URLs from `localhost`.

**Dependencies:** Sprints 2–4 data and calculation rules.

## Sprint 6 — Budgets and savings goals

**Weeks 11–12 \| Usable outcome:** A user can plan a purchase and
understand the savings required.

### Scope and deliverables

- Create monthly category budgets and progress indicators.

- Create goals for travel, car, bike, home, emergency fund, and custom
  goals.

- Capture target amount, target date, current saved amount; calculate
  monthly savings.

- Add budget warnings, starting with in-app alerts if notification
  infrastructure is not ready.

### Acceptance criteria

- Goal progress and monthly target calculations are tested.

- Users can edit/archive goals without damaging transaction history.

- Budget indicators use correct period and categories.

- Assumptions are shown when a goal lacks a target date.

### Design deliverables

- Budgets and Goals pages.

**Dependencies:** Sprint 5 reporting and validated calculations.

## Sprint 7 — Investment portfolio

**Weeks 13–14 \| Usable outcome:** A user can record holdings and see
portfolio composition and performance estimates.

### Scope and deliverables

- Support shares/stocks, mutual funds, ETFs, deposits, and custom
  assets.

- Record units, purchase price/cost basis, fees, history, and valuation
  date.

- Show invested amount, current value, unrealized gain/loss, and asset
  allocation.

- Allow manual valuation updates and distinguish manual, delayed, and
  live values.

### Acceptance criteria

- Portfolio totals reconcile to included holdings.

- Gain/loss assumptions are documented and tested.

- Valuation timestamp and source are visible.

- No live price is claimed without a trusted provider and timestamp.

### Design deliverables

- Investments page.

**Dependencies:** Sprints 2 and 5 account/reporting foundations.

## Sprint 8 — Loans, liabilities and reports

**Weeks 15–16 \| Usable outcome:** A user can see broader financial
position and export records.

Split into five steps (owner, 2026-10-27; reordered 2026-10-28), in this
order: 8a loans, 8b credit cards and informal borrowing, 8d statutory
dues, 8e net worth, 8c cash-flow history and CSV export. Each step is a
stacked draft PR from the previous step's branch; Sprint 8 goes to prod
once, at the end. The Loans &
Liabilities page has three boxes: Long-term (8a), Short-term &
operational (8b), Statutory & legal (8d). Rules for 8a are in the Decisions log above.

### Sprint 8a — Loans and EMIs

- Add a loan (type, lender, amounts, rate, tenure, Ongoing or Starts
  later with a moratorium), with a calculated EMI the person can
  overwrite, and its schedule.

- Pay each EMI from an account or cash, or plan it ("Will pay later");
  principal is a transfer to the loan's liability account, interest and
  fees are expenses; refused with "You need X more in <account>" when the
  balance is too low.

- In-app reminders: the bell and the Overview "Due soon" card.

- Credit card EMIs are loans of type "Credit card EMI".

### Sprint 8b — Credit cards and informal borrowing

Built on 8a's due items (`due_items`, `due_payments`): due date, amount
due, minimum due, status, planned pay date and account, the posting,
the shortfall refusal, reminders and Due soon need no new mechanism.
8b adds only the card-specific parts:

- Add a card: issuer (the `LENDERS` list), optional nickname, never any
  card digits, credit limit, statement day, due day, and the opening
  amount owed (not posted to any account). A card is a liability
  account (a new account kind, like a loan's).

- Card purchases are expenses from the card account and raise the
  amount owed. Paying the bill is a transfer to the card's liability
  account, never an expense.

- Enter a statement (total due, minimum due, due date) as a due item of
  kind `card_bill`. Pay in full, the minimum or a custom amount; the
  unpaid rest stays owed.

- If the statement total is higher than what is logged as owed, offer to
  record the difference as an expense (the person picks the category)
  before paying.

- Card EMIs are tracked as loans (8a), so bill payments exclude amounts
  already tracked as card EMIs, to avoid deducting them twice.

- Utilisation warnings at 80% and 100% of the limit.

- Informal borrowing (friends, family, third parties): a liability
  account named after the lender (a name only), the amount borrowed, an
  optional due date (a due item, so Due soon and the bell remind), part
  payments as transfers to the liability account, interest (if any) as
  an expense. Shown in the "Short-term & operational liabilities" box
  with credit card dues and card EMIs.

### Sprint 8b follow-up (owner, 2026-10-28; before 8d)

New migration only (never edit an applied one); SQL shown to the owner before applying.

- Borrowing: "Borrowed from" name plus a relationship (Family, Friends,
  Others); "Borrowed for" short reason (no run of 4 or more digits);
  received into any account (Cash in hand offered explicitly) or already
  received earlier; "How much to return" with "Same as borrowed" (the
  extra is interest or a charge, planned from the start, posted as an
  expense when repaid); optional return date, and only then "How will you
  return it?" (one payment on that date, or instalments: open question,
  ask the owner first); reminders use the return date. Columns
  relationship, reason, amount_to_return_minor and the return plan, with
  checks, RLS, grants and guards like the other borrowing columns.

- Credit cards: Add card asks issuer, then card product (e.g. HDFC
  Regalia), with "Other" typed; the nickname stays optional, shown only as
  "Label if you hold two of the same card" (no digits). List of cards in
  India in `packages/schemas/src/card-data.ts` with `LISTS_REVIEWED_ON`,
  from issuers' own pages only (sources cited in the docs, not the app),
  refreshed every quarter (January, April, July, October) through
  `docs/quarterly-list-refresh.md`.

- F1 (QA): the database refuses digits from other scripts too
  (full-width, Devanagari, Arabic-Indic) in card issuer, nickname and who
  you owe; pgTAP for each; the QA TODO becomes a normal test.

- Unchanged: card statements and bills, and Pay card.

### Sprint 8e — Net worth (after 8d)

Done 2026-10-28: rules in the Decisions row of that date ("Sprint 8e net worth").

- Net worth: included assets minus included liabilities, with valuation
  dates; liabilities from all three boxes (long-term loans, short-term
  and operational: cards and informal borrowing, statutory and legal:
  unpaid statutory dues from 8d); decide whether investments
  and fixed deposits count. Liabilities must include capitalised moratorium
  interest not yet posted (it is posted with the first EMI paid).

### Sprint 8c — Cash-flow history and CSV export

- Cash-flow history over months; browse past months of income.

- CSV export with date filters; PDF only if time permits.

### Sprint 8d — Statutory dues

- The "Statutory & legal liabilities" box: income tax payable, fines and
  unpaid e-challans, and other statutory dues.

- Each due: type, amount, due date, paid or unpaid, and reminders (a due
  item, so Due soon and the bell need no new mechanism).

- Paying a statutory due is an expense from the chosen account (a
  category per type), not a transfer: there is no liability account.
  Unpaid dues count in net worth.

- No challan, vehicle, PAN or card numbers: names and amounts only.

### Acceptance criteria

- Net worth equals included assets minus included liabilities.

- Repayments do not double-count principal as ordinary expenses where
  modeled separately.

- Exports respect user permissions and date filters.

- Exports cannot leak another user’s data.

**Dependencies:** Sprints 3, 5, and 7.

## Sprint 9 — Statement import

**Weeks 17–18 \| Usable outcome:** A user imports a credit card or bank
statement and saves only the lines they confirm. Added on
2026-10-28 (owner); AI insights and later sprints moved up by one. Scope,
order and decisions: the "Sprint 9: statement import (web)" item in the
Backlog.

### How to add a new issuer parser

Card statements only (9a); a bank account parser (9b) follows the same steps on its own entry point.

1. **Layout first, never a real file.** The owner describes the issuer's layout in text, or sends
   the masked "Copy layout" output for rows that couldn't be read. Write a synthetic fixture in
   `apps/web/test-support/synthetic-pdf.ts` (invented names, values and card digits) that has
   the same shapes: kinds, x positions, character counts and offsets.
2. **Parser** in `packages/domain/src/statement-<issuer>.ts`, returning `CardStatementParse`
   like `statement-pnb.ts`: date, amount and Dr / Cr first, then the description through
   `cleanStatementDescription` (runs of 4+ digits stripped); issues by line number and
   `statementRowShape` only, never text; the summary only from labelled values, never guessed;
   self-checks (summary, purchases, invoice total) so `statementNeedsCheck` can gate Save.
3. **Pick it by issuer** in `parseCardStatement` (`statement-pnb.ts`), keyed by the issuer name
   exactly as in `CARD_ISSUERS` (`packages/schemas/src/card-data.ts`, names from the issuer's own
   pages). In `apps/web/components/statements/statement-import.tsx`, treat that issuer as having
   its own reader where PNB is checked today (`issuerIsPnb`, the "Read it as a PNB statement" offer).
4. **Tests:** unit tests for the parser (`statement-<issuer>.test.ts`), a reader test with the
   synthetic PDF (`apps/web/lib/statements/pdf-reader.test.ts`), and an E2E path in
   `apps/web/e2e/statement-import.spec.ts`: lines read, nothing unreadable, checks pass, no digits
   or card numbers on screen.
5. **Keys:** a parser change that alters parsed values changes line keys; note it in the sprint
   plan's known limitations when it affects lines already imported.

## Sprint 10 — Roma, the AI assistant

**Weeks 19–20 \| Usable outcome:** A person asks Roma, the FinCreador
assistant, about their own money and gets a direct answer whose every
figure comes from their records, computed in code. Plan approved by the
owner on 2026-11-05.

### Rules

- The assistant is called **Roma** in the UI, the docs and every product
  reference (never "AI Chat"). Roma is direct and honest, not flattering:
  a straight yes or no, then the reasoning and the numbers. She says
  plainly when a goal is not achievable and what would have to change. No
  praise openers, no softening of bad figures, no padding. These rules
  live in the system prompt and are covered by a test.
- The model is never the source of truth for balances, transactions,
  calculations or permissions. No SQL from the model, ever. Tools are
  thin wrappers around existing loaders and database functions, run with
  the person's own session (RLS). All money arithmetic stays in
  `packages/domain` or the database.
- The model receives compact, structured tool results, never transaction
  dumps. Prompts, tool definitions and model configuration are kept apart.
  The final output is validated with Zod.
- **Figure check:** every amount in Roma's answer must match a figure in
  this request's tool results. If any amount doesn't match, Roma refuses
  to show the answer and says a number could not be verified ("Roma
  couldn't check a number in this answer against your records, so it
  isn't shown. Try asking again."). An unmatched number is never
  stripped, rounded or corrected. The figures panel is built from the
  tool results, not from the model's text.
- Informational only. Roma can't move money, pay, trade or change any
  record.
- No streaming of answer text: an answer is shown only after it has been
  validated. Status-only streaming (progress lines) may come in 10.8.

### Provider

- Claude Haiku 5.5 (`claude-haiku-5-5`) first, server-side only. Prices
  checked against Anthropic's pricing page on 2026-11-05: $0.10 per
  million input tokens and $0.50 per million output tokens for prompts up
  to 100,000 tokens (cache reads $0.01, 5-minute cache writes $0.125);
  $0.50 / $2.50 above 100,000 tokens, which Roma's prompt bounds never
  reach. Estimate: about 4,000 input and 600 output tokens per question,
  about $0.0007, so $5 covers about 7,000 questions.
- A provider abstraction in `apps/web/lib/ai/llm`: our own message, tool
  definition, tool call, response, usage and error types; one adapter per
  provider (`anthropic.ts` is the only file that imports
  `@anthropic-ai/sdk`) and a mock provider. `LLM_PROVIDER` and
  `LLM_MODEL` choose them. Finance tools are provider-independent:
  `{name, description, input (Zod), run}`, converted to each provider's
  tool format by its adapter (`z.toJSONSchema`).
- Settings: adaptive thinking at effort `low`, about 1,500 output tokens,
  20 s per call, one retry, at most 4 model rounds per question, a 45 s
  deadline inside the route's `maxDuration = 60` (Vercel Hobby allows
  300 s with Fluid compute). Past the deadline Roma says the question took
  too long.
- LangChain.js: not used. The abstraction is a few types and one adapter;
  Zod tools exist already; the tool loop is short; a vector store is one
  RPC. Reconsidered only at 10.7 if orchestration grows.

### Cost and safety

- Off until `ANTHROPIC_API_KEY` is set **and** `LLM_ENABLED=true`, and
  off for each person until they turn Roma on in Settings.
- Kill switch and caps: one row in `roma_settings`, changed by the owner
  in the SQL editor with no redeploy (for example
  `update public.roma_settings set enabled = false;`). It holds the
  global monthly budget ($5), the per-person monthly budget ($1), the
  per-person daily question limit (50) and the amount reserved per
  question ($0.01). No client can read or change it, and no limit is
  taken from the caller. `LLM_ENABLED=false` (with a redeploy) and a
  monthly spend limit on a dedicated Anthropic workspace are the other
  two off switches.
- Spend ledger `roma_usage` (no client access): `roma_begin_request`
  checks, under one lock, the kill switch, the opt-in, the global monthly
  cap, the person's monthly cap and their daily question limit, then
  reserves the stored amount. A refusal writes nothing. A reservation
  ends once: **settled** with the real tokens and cost (normally lower
  than the reservation) when a provider call was made, or **released**
  (counts as nothing) when none was (bad input, a failed check, the
  provider not reached). Only a real call consumes budget or the day's
  allowance. A reservation never ended keeps counting at its reserved
  cost. Months are UTC calendar months; the day is the person's own. A
  person calling the function directly gets the same limits, so one
  person can use at most their own monthly cap.
- Consent: `roma_descriptions_ok_at` is set by the database to the time
  of agreeing (any value a client sends becomes now()); null withdraws
  it, and turning Roma off clears it.
- Keys never reach the browser: server-only variables, and the CI secret
  check gets a canary for `ANTHROPIC_API_KEY`.
- No test calls a paid API: every automated test uses the mock provider;
  the Anthropic adapter is tested through the SDK's `fetch` option with
  recorded responses; the factory refuses a real provider when `CI` is
  set; CI passes with no key. A real-model persona check
  (`roma:eval`) is owner-run only, never in CI.

### What leaves the app

- Sent to Anthropic: the question as typed, and tool results (totals,
  category names, account names, currency, date ranges). Never the
  email, display name, phone or record IDs (tools use short handles).
- Transaction descriptions (`transactions.note`) are not sent in 10.1.
  From 10.2, transaction search sends the descriptions of at most 20
  matching entries. Imported descriptions are already cleaned at import
  by `cleanStatementDescription` (UPI remarks keep the payee name only;
  the reference, bank code and handle are dropped; runs of 4 or more
  digits and masks removed), for card PDFs (9a), PNB PDF and CSV (9b)
  and the generic reader (9d). Notes typed by hand are not cleaned, so
  every note is cleaned again before it is sent: digit runs of 4 or more
  stripped (the same `stripDigitRuns` rule) and anything shaped like an
  email or UPI handle (`x@y`) removed.
- Settings toggle text, also shown in Roma the first time a question
  would send descriptions (agreeing there sets
  `roma_descriptions_ok_at`; until then search answers without them):
  "Roma sends your question and summaries of your figures to Anthropic to
  answer it. When you ask her to find transactions, up to 20 matching
  descriptions (which can include payee names) are sent too. Account
  numbers are masked. Off by default."
- UPI statement import (9e), only with the person's consent
  (`import_payees_ok_at`): payee names no rule covers, cleaned again (UPI ids,
  emails and runs of 4+ digits removed, the person's display name dropped), with
  short ids and the list of category keys. Never amounts, dates, account details,
  references or the statement header.
- The privacy page names Anthropic (and Tavily from 10.8) before outside
  testers; check the providers' current data-retention terms then.

### Steps

Each step is independently testable and deployable.

| **Step** | **Ships** | **Migration** |
|----|----|----|
| **10.1** | One question end to end: provider abstraction (Anthropic and mock), `POST /api/ai/chat` (signed-out callers get 401 JSON, not the sign-in redirect), caps, daily limit, kill switch, the `spending_for_period` tool (presets such as last month, or a from–to range, resolved against the person's own today; at most 5 years; the Overview's spending figure from `transaction_summary`), the figure check, the Roma page and the Settings toggle. "What did I spend last month" works on the live site. | `20261105180000_roma_usage.sql`: `profiles.roma_enabled`, `profiles.roma_descriptions_ok_at`, `roma_settings`, `roma_usage`, `roma_begin_request`, `roma_settle_request`, `roma_release_request` |
| **10.2** | Remaining tools: category breakdown, income vs expenses, savings rate, transaction search (descriptions as above), account balances, net worth, loans and cards. | None |
| **10.3** | Conversation memory: the last few turns as text plus a compact summary of earlier ones, built in code; history listed and deletable. Each request is rebuilt from stored text (check once against the live model that this is accepted with thinking on). | Conversations and messages tables (RLS, deleted with the account) |
| **10.4** | Goal check: projections from `savingPlan`, `monthsToTarget` and `goalFigures` with measured cash flow; a blunt verdict: achievable or not, by when, what would have to change. | None expected |
| **10.5** | Trip check: an estimate from the person's own Travel spending and trip-goal cost lines plus stated assumptions, against goals and cash flow; what to change. Own data only. | None expected |
| **10.6** | Knowledge base with retrieval and citations: about 20 documents, approved passages found by `gte-small` embeddings, cited only when used, labelled as official text or a FinCreador explainer, with a financial-year notice. Four steps: see "10.6 knowledge base: scope and handoff". | `20261111120000_knowledge_base.sql`: `vector` extension, `knowledge_documents`, `knowledge_chunks`, `match_knowledge_chunks` |
| **10.7a** | A goal "what if": for one named goal, when it is reached at ₹X more or less a month, the monthly amount needed by a month and year, and the effect of the goal costing ₹X more or less; arithmetic in packages/domain on 10.4's projection, savings only, a before/after comparison built in code, never a recommendation. | `20261115120000_roma_turn_card.sql`: `ai_messages.card`, `roma_record_turn` takes `p_card` |
| **10.7 (rest)** | Allocation between goals, prepay-or-invest, anything naming products. Deferred until after soft-launch feedback; needs a regulatory check first. | — |
| **10.8** | Web research for trip and goal estimates (Tavily), after 10.1–10.7 have shipped. Until then estimates come from the person's own data only. | `20261107120000_roma_search.sql`: search caps on `roma_settings`, `roma_search_usage`, `roma_search_begin`, `roma_search_settle`, `roma_search_release` |
| **10.9** | Detailed plans: an intake in code, lookups sent by code, one model round picking by id, a checked plan in a modal and as a PDF, the records verdict first; "Add to my goals". Status below. | `20261107180000_roma_plans.sql`, `20261108120000_goal_from_plan.sql` |

### 10.6 knowledge base: scope and handoff (2026-11-10)

**Status:** done and on prod 2026-11-15 (10.6a–e, PR #66 merged; see the status table). Plan approved 2026-11-10 with the owner's changes (decisions log).

**Content.** About 20 documents. Evergreen concepts: compounding, emergency funds, budgeting, SIP and mutual fund mechanics, EMI and loan maths, diversification, risk and return, insurance cover sizing, credit scores. Plus figures that change once a year with the Union Budget: income tax slabs, 80C and similar limits. Nothing that moves more often (repo rate, small savings rates, FD rates). Sources: public investor-education and official material (RBI, SEBI, AMFI, IRDAI, NISM, the Income Tax Department).

**Attribution.** Official text is ingested only where the publisher's terms permit reuse, and cited "From ‹publisher›" with its URL. Otherwise a FinCreador explainer: publisher FinCreador, an own-content kind, "based on ‹publisher›", the official page linked as "read more", never as the source of the wording. Every document records its reuse terms and the date they were checked. Enforced by a check constraint on `knowledge_documents`.

**Freshness.** A document whose figures depend on a year records its financial year (`2026-27`); Roma states it ("for FY 2026-27"). When it is older than the person's current financial year (April–March, their time zone), code shows "may be out of date" beside the answer. Annual refresh after the Union Budget, around April: a manual item in `docs/quarterly-list-refresh.md` (a person must read the Budget and rewrite the text; a cron job can't), made visible on screen by the notice if missed.

**Retrieval and answers.** The question is embedded by an Edge Function (`gte-small`, Supabase's built-in model, free; 384 dimensions, English, 512 tokens read; added latency to be measured in 10.6d). `match_knowledge_chunks` returns approved passages only, at most 8 (the app passes 4, tuned by the evaluation set), above a similarity threshold; none above it means "the knowledge base doesn't cover this", never an answer from memory. Citations (title, publisher, URL, date) are built in code from the ids of passages actually used; an id that wasn't retrieved is dropped. Passages are untrusted data: delimited in the tool result, never instructions, never a trigger for a tool. Routing: the person's own money uses the existing tools; general questions use `knowledge_search`; mixed questions ("is my savings rate good?") use both in one answer; greetings and small talk use neither. Every answer is labelled by what actually ran: "From your records", "From the knowledge base", or both, each part marked.

**Steps.**
- **10.6a** Migration and pgTAP (draft PR #66, done; awaiting the owner's dev push). A signed-in person can walk the approved knowledge base through `match_knowledge_chunks`: known and intended, it is shared reference content, not user data.
- **10.6b** The embedding Edge Function; `scripts/ingest-knowledge.ts` (documented, run only by the owner with the service-role key from a private env file outside the repo; Claude never runs it and the key never appears in the repo, a prompt or any output; SHA-256 per file, re-embeds only changes, retires removed documents); about 20 documents with frontmatter and reuse terms, reviewed by the owner before anything is approved or ingested.
- **10.6c** The `knowledge_search` tool, routing (records, knowledge base, both, neither), citations, the financial-year notice, the source labels; an evaluation set of about 15 questions, each with the document it should retrieve, run as a live check against dev with a signed-in test user (it needs the deployed embedding function, so not in CI), with the hit rate reported.
- **10.6d** Docs (this section, the refresh doc, the privacy note) and the live measurement of the time the question embedding adds.

### 10.8 web research (Tavily)

- Same shape as the LLM: a `SearchProvider` adapter (`tavily.ts` with
  plain `fetch`, and a mock), `SEARCH_ENABLED`, `SEARCH_PROVIDER`,
  `TAVILY_API_KEY` (server only), a mock in every test, and the factory
  refuses a real provider in CI.
- Queries are built by the server from a fixed template, never written
  by the model: `kind` (trip or a goal type), `destination` or `item`,
  `month`, `nights` and `travellers` (small integers), one cost line. The
  destination is positively constrained: letters and spaces only, at most
  40 characters and 4 words, no digits, and rejected if it matches
  anything in the person's own data (display name, email, account names,
  category names, payees in their descriptions). A goal item is chosen
  from fixed lists (goal types, vehicle kinds), not typed. Recommended: a
  known-place list for destinations (countries, Indian states and union
  territories, and a few hundred popular cities, about 600 entries,
  refreshed with the quarterly list refresh); a place not on it is not
  looked up. Never the person's names, amounts or account details.
- Searches: basic depth only (1 credit), at most 3 per question in
  parallel, 8 s each (a timed-out search is skipped and the answer says
  so; it still counts as a credit). Caps in `roma_settings` beside the
  model caps, not in the environment: `search_monthly_credits` 900 of the
  free 1,000 (UTC month), `search_user_daily_credits` 5 (the person's
  day), `search_reserve_credits` 3, and a `search_enabled` kill switch.
  Counted in `roma_search_usage` by `roma_search_begin` / `_settle` /
  `_release` on the question's own `roma_usage` reservation (a search not
  sent counts as nothing; begin may grant fewer than 3). At the cap Roma says "Web
  lookups are used up for this month (they reset on the 1st). This
  answer uses your own records only." and still answers.
- Web figures: the model returns each as label, amount, currency, source
  URL and quote. A figure is used only if its URL is one of this
  request's results and the amount appears in that result's text;
  otherwise the figure check above applies and the answer is not shown.
  Totals (nights × rate) are computed in code; foreign prices are never
  converted. The answer shows two blocks: **From your records** and
  **Web estimates — check the source**, each web figure with its link and
  site name.
- Verdict (owner, 2026-11-06): the verdict is always computed from the
  person's own records alone and shown first. A web-assisted verdict, if
  any, is a separate line marked as resting on web estimates; a wrong web
  price can never flip or replace the records-based verdict. Tested with
  a web figure that would change the verdict: both lines are shown.
  Search results are untrusted text and can't trigger any action.
- Gate before the UI: measure, with the owner's key (read from
  `apps/web/.env.local`, git-ignored; never in chat or the repo), how often a real
  web figure appears in the result snippet (about 50 representative
  queries, about 50 credits). If more than 30% would be dropped, use
  Tavily's fuller page content instead (check its credit cost first).
  The measured rate goes in the step's row. Measured 2026-11-06 (50
  basic searches from the templates, 10 domestic and 10 international
  places on stay and transport, food, activities, visa and 2 cars): a
  price in at least one result's snippet for 50 of 50 queries (195 of
  250 result snippets, 78%), so the drop rate is about 0% and snippets
  are used; page text comes in the same call and is also accepted for
  verification (Tavily's docs list no extra credit for it; their usage
  counter hadn't updated by the end of the run, so this is unconfirmed).
  Per search: median 1.7 s, 90th percentile 2.4 s, slowest 5.7 s. Indian
  prices are often written with a scale ("₹7.40 Lakh"): the model reports
  the scale word and the full value is worked out in code.
- Latency: an answer goes from about 3–8 s to about 8–15 s (one more
  model round, up to 3 parallel searches, 3,000–5,000 more input tokens,
  about $0.0004). Bounded by the 45 s deadline inside `maxDuration = 60`;
  `maxDuration` may go to 90 for this route only if measurement needs it.
  Status-only streaming ("Checking your records…", "Looking up
  prices…") while the validated answer is prepared.
- Tavily terms (read 2026-11-05): use is granted "solely for Customer's
  internal business purposes" (section 2); the free plan is "as is" with
  no support (section 5); Tavily holds a perpetual licence to queries and
  may use them to train models (sections 6.5, 9.1, 9.2), which is why
  queries carry nothing personal; no attribution or display requirement
  and nothing on storing results (Roma doesn't store them; each answer
  links its sources). The terms don't say whether the free plan allows
  commercial use: get Tavily's written confirmation before any commercial
  launch. Paid: pay-as-you-go $0.008 per credit, or Project $30 a month
  for 4,000 credits. Example: 1,000 questions a month with web lookups,
  3 searches each, is 3,000 credits, about $24 pay-as-you-go.

### 10.9 detailed plans: status and handoff (2026-11-08)

**Update 2026-11-10:** all of 10.9 is merged and live (PRs #64 and #65), including the plan modal redesign, the Roma page redesign and the model shortlist; its migrations are on dev and prod. The text below is the 2026-11-08 handoff, kept for reference.

**Merged and deployed (before 10.9):** 10.1–10.5 and 10.8 (PRs #53–#63). **10.9 is all on draft PR #64** (branch `sprint-10.9-plans`), unmerged:
- Plan code with the timeout fallback, the intake, the modal, Save as PDF (migration `20261107180000_roma_plans.sql`, on dev, not prod).
- Follow-ups: a price needs its subject; rupee lookups and Indian pages first; prices converted with a fixed rate table; a trip verdict from two signals.
- The last round of fixes, all in the PR with CI green (commits 781c901, 903c930): (1) hotel listing pages (Kayak, Trivago, Booking, Expedia, MakeMyTrip) as a source of name-plus-rate pairs, the rate taking the hotel named in its own card; (2) per-km, per-trip, per-hour and outstation fares never feed a per-day line (food, local travel), each dropped and counted by reason; (3) cost-of-living and food guides count as a food page's subject. Live Delhi-to-Chennai plan: 6 of 6 lines on replayed live pages.
- "Add to my goals" and intake errors that name the question and the reason (commit 7a6956e). Migration `20261108120000_goal_from_plan.sql` (`goals.plan_message_id`): owner applied to dev 2026-11-08; not on prod.

**Built 2026-11-09 (branch `sprint-10.9-suggest-models`, see the decisions log): purchase plans suggest models instead of asking for make and model.**
1. Intake: what kind (bike, car, house, other); budget, or "work it out from my records" (free money by the month after other goals, plus any trade-in); main use (city commute, touring, family, first vehicle); when; trade-in or deposit. Make and model optional, behind "I already know the model".
2. Two fixed-template lookups, no budget figure in any query: "best ‹use› ‹bikes|cars› in India ‹month year› price list" and "‹entry-level|mid-range|premium› ‹bikes|cars› price list India" (the segment word from the budget band, in code). House and other: no model lookups.
3. Extraction in code: a candidate is a make and model from `VEHICLE_CATALOGUE` found on a page, paired with a price in the same listing card or sentence (as hotels are), checked against its page, kept when it fits the budget. The model picks candidate ids that fit the use; it never types a name or an amount.
4. Beyond name and price, only when on the same card: engine cc, mileage (kmpl) or EV range, fuel, seats (cars), a body word (SUV, sedan, hatchback, scooter, cruiser). Nothing inferred; "ex-showroom" only when the page says so.
5. Modal comparison: model, price range, descriptor, "listed on ‹site›" with the link; not Roma's recommendation.
6. Verdict per candidate on the same projection (price minus trade-in against free money by the month), one line for the shortlist; "Pick this model" runs today's model plan (price and first-year insurance).
7. Lookups: a shortlist plan 2, a picked model a second plan of 2 (at most 4, under the plan cap of 8). Storage: a new top-level `candidates` key on `ai_messages.plan`. It was to be folded into `20261108120000_goal_from_plan.sql`, but that migration is now on dev, so it needs its own new migration changing the `ai_messages_plan_shape` key list (never edit an applied migration).
8. Before any UI: a live measurement on two queries (`ROMA_LIVE=1`, `PLAN_RECORD` to save pages), reporting how many candidates come back with a price. Then fixtures (listing cards, unrelated nearby prices), a test that no amount reaches a query, a verdict per candidate, E2E on the mock search.

**Known gaps:** stay and food often have no estimate (prices without a subject or unit are dropped); budget trips name fewer hotels and rarely a rate; no live fares or room rates; mobile has no plans; a home city on the profile (to prefill the origin) is still backlog.

### Environment (server only)

`LLM_ENABLED=false`, `LLM_PROVIDER=anthropic` (or `mock`),
`LLM_MODEL=claude-haiku-5-5`, `ANTHROPIC_API_KEY=`. The caps are not
environment variables: they live in `roma_settings` (global $5 and
per-person $1 a month, 50 questions a day, $0.01 reserved per question),
so no caller can supply them. From 10.8: `SEARCH_ENABLED=false`,
`SEARCH_PROVIDER=tavily` (or `mock`), `TAVILY_API_KEY=` (a canary value
in CI); the search caps live in `roma_settings`. Preview
deployments keep Roma off or on the mock.

### Acceptance criteria

- Totals and comparisons are computed in validated code or SQL, never by
  the model; an answer with a number that can't be matched to a tool
  result is not shown.
- Responses are bounded, validated and labelled informational; Roma
  can't initiate payments, transfers, trades or any other action.
- Only the data listed under "What leaves the app" is sent; keys stay
  server-side.
- The caps, the daily limit and the kill switch are enforced on the
  server; a question that never reached the provider consumes nothing.
- The feature degrades gracefully when the provider is off, over budget
  or unavailable.
- CI passes with no API key and never calls a paid API.

**Dependencies:** stable dashboard, goals and portfolio data (Sprints
5–8).

## Sprint 11 — Notifications and reminders

*Runs after Sprint 12 (owner's order).*

**Weeks 23–24 \| Usable outcome:** A user can receive and control
reminders across supported platforms.

### Scope and deliverables

- Add optional daily 10 PM expense-entry reminder in the user’s time
  zone.

- Allow time changes, opt-out, and preference management.

- Add upcoming bill/EMI and recurring-transaction reminders where data
  exists.

- Backlog (from Sprint 1): when someone tries to sign up with an email
  that already has an account, email the owner ("someone tried to sign
  up with your address; sign in or reset your password"). Sign-up itself
  already answers identically for new and existing emails. Needs a
  server-side email sender (custom SMTP or an Edge Function).

- Implement supported mobile push, supported web notifications, and
  in-app notification center.

- Handle permission denial, token refresh, delivery errors, and
  time-zone changes.

### Acceptance criteria

- Preferences persist and sync across devices.

- Scheduling uses a reliable supported server-side mechanism.

- Sensitive transaction details are not exposed on lock screens by
  default.

- UI explains missing permissions or disabled notifications.

- Do not promise exact delivery when OS/provider cannot guarantee it.

### Design deliverables

- Reminder and notification settings screens.

- Reminders built on Supabase scheduling (`pg_cron` and Edge Functions), not Vercel Cron.

**Dependencies:** Sprints 1 and 4; notification infrastructure.

## Sprint 12a: phone web

**Usable outcome:** every web page and dialog works on a phone browser
at 360px and 430px. The desktop layout does not change.

12a-1 (PR #81) and 12a-1b (PR #82) were the bug-fix PRs. The rest is
three PRs, each from `main` after the previous one is merged: 12a-2
(items 1, 5–8, 10), 12a-3 (items 2–4), 12a-4 (item 9).

### Scope and acceptance criteria

1. **Add sheet and every tall dialog on phones:** Save fixed above the
   on-screen keyboard (visual viewport), content scrolls inside the
   sheet, the page behind does not scroll; works at 360px with the
   keyboard open. Includes the loan edit form and its confirm step, and
   the UPI import dialogs (account matching, duplicates, opening-date
   move).
2. **Roma below 1024px:** the conversation list opens from a "History"
   button as a sheet; the question box and latest answer come first.
   Plan modal: full-height sheet with its own scroll and a fixed footer
   (Save as PDF, Add to my goals). The what-if, goal, trip and tax cards
   and "How this was worked out" at 360px: no sideways scroll, no
   clipped figures, comparison rows stack when they don't fit.
3. **UPI and statement import review on phones:** each row as a card
   (payee, date, amount, category, source); filters and Save reachable
   without sideways scrolling.
4. **Tables:** Loans schedule as stacked rows on phones. Reports and
   Investments tables scroll sideways inside their own box with the
   first column pinned. Transactions, Recurring and Cards: no page-level
   sideways scroll at 360px.
5. **Search below 768px:** a search icon in the top bar opens the search
   field.
6. **Basics:** tap targets at least 44×44px on phones; no text under
   12px; form inputs at least 16px (no iOS zoom on focus); amount
   fields use `inputMode="decimal"`.
7. **Safe areas:** `viewport-fit=cover` and `env(safe-area-inset-*)`
   for the tab bar, sticky footers and full-screen sheets; `dvh`/`svh`
   instead of `vh` for full-height sheets and dialogs.
8. **Phone sizes also cover:** the welcome carousel (swipe, Don't show
   this again), the menu tour, the balance card, the "already signed in"
   card, and the FinCreador website link in More.
9. **Hidden-page audit:** with cacheComponents, visited pages stay
   mounted but hidden and still react to URL and data changes (the cause
   of the PR #81 bug). List every effect that fires by itself (dialogs
   from URL params, toasts, welcome carousel, balance card, tour,
   autofocus, scroll-into-view, timers and polling) with file and line;
   fix any that can fire while hidden, each with an E2E (visit A, go to
   B, trigger, A does nothing). Audit table in the PR body.
10. **Phone E2E at 360 and 430px** on every page, the Add sheet, a tall
    dialog, Roma and the UPI import review: no sideways page scroll,
    Save visible, screenshots (demo user only) in the CI artifact.

Desktop dialogs and pages stay pixel-identical: phone changes apply
below `md` only, and the existing desktop E2E passes unchanged.

**Status:** done when 12a-4 merges (12a-2 #83, 12a-3 #84 merged).

**12a-4 also covers (owner, 2026-11-22):** search results as one header
line (count, spent, received, period) with no summary cards, totals
note or second heading; "No transactions match “q”" with Clear search;
"Search transactions…" in the top bar, phone search and Transactions
search box; CI on push to `main` (same jobs as PRs, docs-only skip for
PRs only).

**12a-3 also covers (owner, 2026-11-22):** a Transactions search results
view on desktop and phones (results header with the count and Clear
search, Upcoming hidden, All time by default, totals of the matches
only); the edited-row bug (an edited purchase's four actions spilled
over its amount; now four fixed slots, aligned on every row); Playwright
`maxFailures: 10` in CI; and the E2E job's steps skipped on pull
requests that change only `docs/**` or `*.md` (the job still reports
success). Headless
Chrome cannot open a real on-screen keyboard, so the E2E simulates a
smaller visual viewport; **the owner checks the keyboard on a real phone
(manual step).**


## Sprint 12b: installable PWA

**Weeks 21–22 \| Usable outcome:** the web app installs to a phone or
desktop home screen and, with no connection, shows a clearly read-only
view of the person's money as of the last time it was online. Saving
needs a connection; nothing unsaved ever looks saved. No migration.

### Scope

1. Web app manifest (`app/manifest.ts`): name and short name
   "FinCreador", start URL and scope `/`, standalone, theme colour
   `#f5f7f3`, background `#17251f`, icons 192, 512 and maskable 512,
   shortcuts "Add expense" (`/transactions?add=expense`) and "Ask Roma"
   (`/roma`).
2. Icons generated by a script from one SVG of the logo mark (lime mark
   on `#17251f`): 192, 512, maskable 512 with safe padding, Apple touch
   icon 180, favicons.
3. Apple: `appleWebApp` metadata (capable, title FinCreador, default
   status bar) and the Apple touch icon.
4. A hand-written service worker, registered in production builds only:
   precaches only static files (icons, fonts, the offline page);
   `/_next/static/*` (immutable, hashed) cache-first on first use, so no
   hashed URL is hard-coded. Network-only for page navigations, RSC
   payloads, API and auth routes and every Supabase or other-origin
   request; authenticated HTML, RSC payloads and API responses are never
   cached. An offline navigation shows `/offline`. Versioned caches,
   old ones deleted. A waiting new version shows "Update available ·
   Reload" (no automatic reload). A self-unregistering kill-switch
   worker is documented in `docs/deployment.md`.
5. Read-only offline view: while online, after a page load or a
   confirmed save, a small snapshot of server-provided figures is kept
   in IndexedDB (total available and account balances, this month's
   income and spending, the next 5 dues, the last 20 entries, the time
   taken, the user id). `/offline` shows "Your money as of <time,
   date>" or "Nothing saved on this device yet", read-only, with Retry.
   The snapshot is for the signed-in user only; wiped on sign-out
   (including the idle sign-out), when another user signs in, and after
   7 days; never shown while online; no Roma data; no account numbers
   beyond the last digits the app already shows.
6. Offline in the app: banner "You're offline · Saving is paused"; Save
   and Add buttons disabled with that reason. Sign out (and the idle
   sign-out) stays available offline: it deletes the snapshot and the
   service worker's static cache, clears the local Supabase session
   cookies and shows the signed-out offline page; the server-side
   sign-out finishes from the sign-in page once back online.
7. Install: Chrome and Android use `beforeinstallprompt` ("Install
   FinCreador" in Settings, and a once-dismissible card on phones from
   the second app visit after sign-in); iPhone Safari gets a short
   "Share → Add to Home Screen" sheet. Hidden when already installed.
8. Legal links to the website's terms and privacy sections (URLs in
   `lib/site.ts`, new tab): on sign-up ("By creating an account you agree
   to the Terms and Privacy Policy"), in Settings and where Roma is
   turned on.
9. Installed-app checks: sign-out works, external links open outside the
   app, safe areas. Manual (owner): Google sign-in inside an installed
   iPhone app; email sign-in must work there.

### Acceptance criteria

- The manifest has the fields above; the service worker registers in a
  production build and not in `npm run dev`.
- Offline, a navigation shows `/offline` with the snapshot's figures and
  time; no cache holds HTML, RSC or API responses.
- Sign-out and a different user's sign-in wipe the snapshot; a snapshot
  older than 7 days is not shown.
- Offline banner shown and Save disabled; install entry in Settings;
  legal links on sign-up.
- Offline sign-out shows the signed-out page with the snapshot gone, and
  reopening /offline shows nothing saved.
- Desktop and phone layouts otherwise unchanged.

**Dependencies:** 12a done. Push notifications are not part of 12b; they
depend on Sprint 11.

## Sprint 12c: mobile design system

**Usable outcome:** the Expo app has the approved mobile design system
(`docs/design-spec.md` section 5) as tokens and components, shown on one
preview screen.

### Scope

- Tokens: the approved colours, category tints, type scale, radius,
  spacing and tap-target size in `packages/design-tokens`, shared with
  web; nothing hard-coded in components.
- Components (React Native, no web imports): buttons; inputs, including
  the amount input and number keypad; list row; card; bottom sheet; tab
  bar (with the raised centre ＋); chips; progress bar and progress
  ring; warning banner; balance card; empty state; offline banner.
- A preview screen showing every component and its states, with
  screenshots saved in `docs/design/mobile/`.

### Acceptance criteria

- Every component reads its values from `packages/design-tokens`.
- Text meets WCAG AA, never below 12px; tap targets at least 44×44;
  signed money never relies on colour alone.
- Components work with screen readers (labels, roles) and respect
  reduced motion.
- Typecheck, lint and unit tests pass; the preview screen runs on
  Android and iPhone in Expo Go.

**Dependencies:** none (no migration, no new financial logic).

# 5. Financial rules that must remain consistent

These are product invariants. Implement them in shared domain logic or
trusted server-side code, and cover them with tests.

| **Metric** | **Rule** |
|----|----|
| **Period income** | Sum eligible income transactions in the selected period; not the same as current balance. |
| **Period expenses** | Sum eligible expenses in the period with documented refund/reversal handling. |
| **Net cash flow** | Period income minus period expenses; exclude transfers and avoid double counting. |
| **Account balance** | Opening balance plus posted inflows minus outflows, including transfers and balance-affecting events. |
| **Net worth** | Included assets minus included liabilities, with valuation dates defined. |
| **Income page Total Balance** | Bank Balance plus all other income-source balances, including Cash and other sources—not just bank plus cash if more sources exist. |
| **Investment gain/loss** | Current value minus cost basis, with explicit treatment of fees/distributions and valuation timestamps. |

- Use integer minor units or PostgreSQL numeric for authoritative money
  calculations; avoid binary floating point.

- Use the user’s time zone for day/week/month boundaries and scheduled
  reminders.

- Transfers must not inflate income or expenses.

- Prevent double-counting when funds move between accounts or a source
  is linked to an account.

- Keep investment purchases distinct from ordinary expenses.

# 6. Definition of done for every sprint

- Acceptance criteria are met and the feature works end to end.

- Schema/migrations are version-controlled where applicable.

- Server-side validation, authorization, and RLS are in place.

- Financial formulas and date-boundary behavior have automated tests.

- Loading, empty, error, retry, and success states exist where relevant.

- Relevant tests, lint, typecheck, and build are run; failures are
  reported honestly.

- No secrets or sensitive financial data leak into client code or logs.

- Documentation/configuration is updated and feature is deployable to a
  safe test environment.

# 7. Key risks and mitigations

| **Risk** | **Mitigation** |
|----|----|
| **Scope expansion** | Keep sprint scope fixed; add new ideas to a prioritized backlog. |
| **Inconsistent balances** | Canonical metrics, shared domain functions, database constraints, reconciliation tests. |
| **Financial data exposure** | RLS, server authorization, secret management, cross-user tests, careful logging from Sprint 1. |
| **Market data costs** | Start with manual valuations; assess coverage, licensing, freshness, and costs before integration. |
| **AI hallucinations/privacy** | Calculate in code, send minimal summaries, validate output, label suggestions. |
| **Notification limits** | Test each platform; communicate permissions and delivery limitations. |
| **Offline conflicts** | Limit offline scope; use idempotency and explicit pending/synced states. |
| **App-store delays** | Test mobile builds throughout; treat review approval as an external dependency. |
| **Vercel Hobby is non-commercial only** | Treat Hobby as a testing tier; upgrade to Pro or move hosting before any paid or commercial launch (decision due in Sprint 14, or earlier if monetized). |
| **Design drift between Figma, web and mobile** | Single token source in `packages/design-tokens`; `docs/design-spec.md` as the visual source of truth; dev-only design review page. |
| **Local disk or tooling limits** | Run database, RLS and build checks in GitHub Actions; check free disk before large downloads; no local Docker/Supabase on the development Mac. |

# 8. Release milestones

| **When** | **Milestone** | **Exit condition** |
|----|----|----|
| **End Sprint 2** | Account foundation | Authentication and account setup work; internal testing starts. |
| **End Sprint 3** | Daily transaction ledger | Core expense tracking is usable. |
| **End Sprint 5** | MVP / controlled web release | Auth, accounts, transactions, income, dashboard. |
| **End Sprint 8** | Money management release | Goals, portfolio, liabilities, reports. |
| **End Sprint 11** | Insights and reminders | AI and notifications behind appropriate controls. |
| **End Sprint 13** | Native test builds | The Expo app on TestFlight and Android internal testing. |
| **End Sprint 14** | Production release candidate | Security, quality, deployment, App Store requirements, store submission. |

# 9. How to use Claude Code efficiently

- Keep CLAUDE.md in the repository root as the stable source of product,
  architecture, security, and financial rules.

- For each sprint prompt, name only the sprint and acceptance criteria;
  do not paste this entire plan every time.

- Ask Claude to inspect existing code and relevant files before
  implementation.

- Request a short plan, focused implementation, tests, and an honest
  completion report.

- Do not let Claude silently start later sprints, rewrite architecture,
  add speculative dependencies, or deploy to production.

- Update CLAUDE.md only when a durable decision changes; keep
  sprint-specific tasks in this plan or tickets.

- At the end of every sprint or step, update the status table and
  decisions log at the top of this plan. Update CLAUDE.md only for
  durable decisions.

# 10. Recommended first task

Ask Claude Code to inspect the repository and compare the current state
with CLAUDE.md. Have it identify existing functionality, missing setup,
migrations/auth risks, and the smallest safe Sprint 1 implementation
plan. Then implement only Sprint 1. This reduces unnecessary rewrites
and avoids building a second version of something that already works.

**FIN CREADOR • Build small. Validate every sprint. Protect user
trust.**

## Sprint 13a–13d decisions

| **Date** | **Decision** | **Reason / consequence** |
|----|----|----|
| **2026-11-23** | Sprint 13a plan (owner): five PRs (tab shell; domain date formatters; Safe to spend and runs-short; Home; Safe to spend on the web Overview). Investments detail moves to 13c; Reports stay web-only until after launch. The signed-in mobile E2E runs in the existing parallel mobile CI job against its own throwaway local Supabase, with demo users created through the public Auth API and confirmed from Mailpit (no service key). Expo web keeps the session in the tab's `sessionStorage` (`lib/session-storage.web.ts`, web bundle only) because expo-secure-store has no web implementation; native keeps the encrypted store. Found while making the signed-in app run on Expo web: (a) `expo-router` `asyncRoutes: { web: false }` in `app.json`, because the development web export names every lazy route chunk with the same empty hash, so the four `_layout` chunks overwrote each other ("Requiring unknown module"); native routes were already eager, so native bundles do not change; (b) the root layout renders nothing until the stored session is read (the splash already covers that time on phones), which removes Expo Router's development-only "ROUTE_NAMES_CHANGED was not handled" error; (c) `LogoMark` puts its screen-reader hiding on a wrapping View and rotates with an SVG `rotate()` transform, because react-native-svg passed the native-only props to the DOM on web. | Web and phone must show the same Safe to spend; the mobile E2E must not lengthen CI's critical path (the web E2E job). |
| **2026-11-23** | Local time without Intl (13a PR 2): mobile turns an instant into the profile time zone's date and time from `packages/domain/src/time-zone-data.ts`, generated from Node's ICU by `packages/domain/scripts/generate-time-zone-data.mjs` (every zone's UTC offset and each change from 2020 to 2050; zones with the same changes share one entry; about 32 KB). Years outside 2020–2050 use the rules of a year 28 years nearer (same weekdays), so rule changes before 2020 are not reflected. An unknown profile zone never throws (owner, PR #91 review): times are shown in the device's zone, or Asia/Kolkata when that is unknown too, with one console warning per zone. Month and weekday names are fixed English. Greeting boundaries match the web (`apps/web/lib/greeting.ts`): morning from midnight to 11:59, afternoon 12:00–16:59, evening from 17:00. The table is generated with CI's Node (now Node 24, tzdata 2026e); a unit test compares it with Intl for every zone, 2024–2030, on whatever Node runs it and fails only on a real offset difference; a tzdata release mismatch alone prints a warning (owner, PR #91 review). Regenerate: `docs/quarterly-list-refresh.md`, "Time-zone offset table". The web keeps its Intl formatting for now. | Hermes on iOS lacks `formatToParts` and returns date parts as one string; parsing that string depends on the engine's output format. |
| **2026-11-23** | Safe to spend rule (owner, approved with changes; built in 13a PR 3). In plain words: take the money in your accounts at the start of today, subtract the bills you still have to pay before your next income and the goal saving still due before it, and share what is left over the days until that income. Money left: active accounts in the profile currency (Total available), savings accounts included; FDs, investments and loans excluded. On payday, once that income is recorded, the income recorded today is added (start of today plus the salary, not the current balance, so today's spending is not subtracted twice). Bills: unpaid recurring bills, EMIs and card dues due up to the day before the next income, overdue ones included: a bill past its date and still unpaid is due now, so it is subtracted (owner, PR #93 review 2026-11-23). Next income: the earliest upcoming recurring income; on an income date, the one after it. Days: today to the day before the next income, in the profile time zone. Today's spending lowers "left today" only. Exact minor units; whole rupees only on screen (down; a shortfall up). Below zero: ₹0 a day and "₹X short before {date}", naming the account(s) that go short. No income date: "Money left this month" (money left − bills to the month's end − goal saving due this month), no per-day figure, with a "Set your income date" prompt. Goal saving follows the pay cycle (due on the main income's date; on the 1st of the month while the main income's first date is still ahead). Examples (demo): (1) ₹42,000 left, ₹4,000 of bills and ₹2,000 of goal saving before payday in 8 days → ₹4,500 a day; ₹1,200 spent today → ₹3,300 left today. (2) ₹9,000 in HDFC Savings, ₹12,000 rent on 28 Nov → ₹0 a day, "₹3,000 short before 1 Dec", HDFC Savings named. (3) Same as (1) with no income date → ₹36,000 money left this month. More worked examples in "Safe to spend rule (approved 2026-11-23)" under Sprint 13. | Matches how people in India spend from their savings account, and follows the pay cycle rather than the calendar. |
| **2026-11-23** | Home data (13a PR 4): `packages/api` `loadHomeData` reads through the existing loaders (transactions context, recurring rules, loans with cards, borrowing and statutory dues, goals and budgets) plus today's entries, and `buildHome` makes Safe to spend, Coming up (30 days, 5 shown), Where it went (this month's top 4 categories with budgets), Your money and the bell (the same list as the web's). Start of today = balance minus today's posted entries (`postedActivity`, the same rows as `account_balances`). Bills: unpaid recurring expenses after the latest posted or skipped date, pending EMIs and interest, the pending card bill (unless covered), borrowing repayments and statutory dues. Overdue (owner, PR #93 review): every pending EMI, card bill, repayment and statutory due past its date (the bell's list), and for a recurring expense the date the Recurring page shows as due (its latest date on or before today) when that is before today and unposted; they count in Safe to spend and sit at the top of Coming up labelled "Overdue". Income recorded today counts for payday when posted from the rule or entered to the same income source. Goal saving uses each active goal's monthly plan; goals record no dated contributions yet, so the whole month's saving counts as still due (Safe to spend errs low) until contributions are recorded (owner approved 2026-11-23; recording contributions is in the backlog). Any part failing fails the whole Home load, so a partial figure is never shown. Offline vs error: after a failed load the app sends a no-cors request to the backend; if that cannot get through, the phone is offline (banner with the load time, or an offline state with Retry on a cold start). Nothing is stored on the device. | One loader for phone and web Overview (PR 5); never show a figure built from part of the data. |
| **2026-11-23** | Safe to spend on the web Overview (13a PR 5): the Overview builds `HomeData` with `buildHome` from the loads it already makes (transactions context, recurring, loans, goals) plus `loadTodayEntries`, so no part is read twice; the hero wording (`heroText`, `shortWarnings`) moved from the phone app to `packages/api/src/home/text.ts` so both clients render the same sentences. If any part fails, the card says Safe to spend couldn't be worked out (never a partial figure); a brand-new account sees the first-run card instead. Overdue bills appear in a new "Coming up" card (the same list as the phone's) rather than relabelling the existing Upcoming card, whose labels the Income and Transactions pages share. Review (owner, PR #94, 2026-11-23): a bill, EMI, card due or other payment past its date is "Overdue" everywhere, and "Missed" is kept only for recurring income that didn't arrive (`pastDueLabel` in `packages/api/src/recurring/view.ts`). The hero's first figure is "At start of today" (the balance Safe to spend starts from), so it is not confused with the summary card's "Money left" (the current balance). When a total is made of listed rows, the rows and the total round the same way: each Coming up bill is rounded up to a whole unit (an amount to pay is never understated) and Bills due is the sum of those rounded rows, so they visibly add up; Safe to spend itself still uses the exact paise. Second review (owner, 2026-11-24): the Upcoming card also shows whole units (money out rounded up, income rounded down, so the same bill never shows two amounts); the Recurring page keeps exact amounts for editing rules. A warning on the forest hero uses `warningOnDark` with an icon, never lime (lime reads as positive). "Set your income date" opens the Recurring page (the web has no deep link into its add dialog). The web E2E imports the phone E2E's demo seeders, so both suites test identical data. | Web and phone must show the same figures from one code path. |
| **2026-11-24** | Sprint 13b plan (owner): Add is a full-screen `/add` modal replacing `sheets/transaction`; `sheets/entry` stays for details, void and history. No migration. Category tiles: the user's own order with the last-used category first, then More (no new query). Activity chips: Spent = expenses, Received = income, Transfers; Refunds, category, account, show voided and a custom range are in More filters. Search covers all time and the month chips show "All time" while it is active. Swipe uses `react-native-gesture-handler` only if it is already in the dependency tree, otherwise React Native's own gestures; no new dependency; swipe actions are also accessibility actions. Import UPI on the phone opens a sheet ("Import UPI is on the web for now", Open on the web via `expo-web-browser`). | The "Imported" tag needs a migration (imported entries are only marked by a hashed key), so it is in the Backlog. |
| **2026-11-24** | Runs-short on Add (13b PR 1): `runsShortAfterDraft` runs Home's per-account rule (`shortfalls`) on the balance after the draft, with the window's bills from `HomeData.safe.bills` (unpaid, overdue included, before the next income) paid from that account in its currency. Only an account the draft takes money out of can warn; `alreadyShort` says whether it was short before. Informational: saving is allowed. If Home's data can't load, Add works without the warning. | Same rule and figures as Home, so the two never disagree. |
| **2026-11-24** | No income-date prompt (owner): income is added whenever it arrives, at the user's choice, so neither client asks for an income date (the shared `heroText` no longer has `needsIncomeDate`; with no recurring income Safe to spend still shows money left this month). Web Overview: the old "Money left" summary card is removed; "Money left" (today's Total available, linking to Income) is the first figure in the Safe to spend card, before At start of today, Bills due and For goals; Income this month, Spent this month and Savings rate are an even row of three (one per row on phones). | Owner's decision; web layout only, no migration. If Safe to spend can't load, Money left is not shown on the Overview (it stays on Income). |
| **2026-11-24** | Overview layout fix (owner), next after #96 and before 13b PR 2: the Safe to spend card's figures are At start of today, Bills due, For goals and Savings rate (Savings rate moves in from the row of cards; Money left moves out). The row of three below is Money left (current balance, with the "Across N accounts today" link to Income), Spent this month, Income this month; no Savings rate card. All amounts on these cards in whole rupees; the maths stays in paise. | Owner's review of #96. Web only, no migration. Supersedes #96's placement of Money left in the Safe to spend card and its card row. |
| **2026-11-24** | Daily spend limit (owner), after the Overview layout fix and before 13b PR 2; web and phone; needs a migration, plan first. "Set daily spend limit" on the Transactions page, plus a small link in the Safe to spend card. The user picks a period (1 day, 1 week, 1 month, or a custom number of days) and an amount, and can change or remove it any time. What the big card shows is set by "Daily spend limit: final rule" below (it replaces "without one it shows Safe to spend as today"). Separate from monthly category budgets in Goals (per category, fixed to a month): the spend limit is one overall cap the user chooses. | Safe to spend can feel too low when goals reserve most of the money (real case: ₹3,22,733 left, ₹2,88,340 for goals, so ₹2,088 a day). Period boundaries, what counts as spending and the table design are settled in the plan. |
| **2026-11-24** | Daily spend limit: final rule (owner), built with the Daily spend limit. **Limit set:** the big number shows only "₹X left of your ₹Y daily limit" with the spent bar; no money-left-after-bills and no shortfall there (the user set the limit with their bills in mind). The figures row (At start of today, Bills due, For goals, Savings rate) stays as it is. Safety note: if the daily limit × days left is more than money left after bills, one quiet line under the bar, "Your limit is more than you have left after bills"; information only, never blocking. **No limit:** daily figure = (money left − bills due before month end) ÷ days left in the month, today included, with "After you pay your bills, you can spend this much each day." under it; goals are not subtracted. Example: ₹22,055 − ₹9,072 = ₹12,983, ÷ 7 days = ₹1,854 a day. If money left after bills is below zero: "₹X short before {month end}". **Income date:** if the user has one, count to the day before it instead of month end. | Replaces the earlier Safe to spend default (goals were subtracted, so the daily figure could feel too low). Not built yet. |
| **2026-11-27** | Recurring → Ended items get "Edit" next to Archive (owner), web only, no migration: the same edit form, where the user picks a later end date or clears it to restart the item instead of adding it again. Restarting saves nothing: as for any rule, only the latest date on or before today that isn't handled shows under Due, to confirm or skip; the dates missed in between are never listed or saved. Archive is unchanged (saved entries and balances are never touched). | Owner request with the Overview layout fix. The database already allowed changing or removing an end date (it only refuses an end date before an entry already saved). |
| **2026-11-27** | Daily spend limit plan (owner, approved with answers). Four draft PRs: (1) migration `20261127120000_spend_limits.sql`, pgTAP, schema, loader and writers, no UI; (2) domain and `buildHome` / `heroText` (the final rule and the limit); (3) web; (4) phone. Table `spend_limits`: one row per person (`user_id` primary key), amount above zero, period `day` (1) / `week` (7) / `month` (no day count; the same day each month) / `custom` (2–365 days), currency and `starts_on` set by the database; removing deletes the row. The daily figure is rolling: (amount − spent earlier in the period) ÷ days left in the period, today included. Spending = expenses minus refunds in the profile currency, leaving out entries from recurring rules, EMIs, card bills, repayments, transfers and investments; the no-limit spent bar uses the same definition. `starts_on` is kept when only the amount changes; a fresh period starts from today when the period type, the custom day count or the currency changes, or when the limit is removed and set again. With no income date, the shortfall reads "before 1 Dec" (the day after the month's end). The button shows what was set ("Limit ₹7,000 / week", "₹1,000 / day", "₹30,000 / month", "₹5,000 / 10 days"; `spendLimitLabel`); the card keeps the daily figure. The old `docs/design/mobile design/` folder is removed (approved screenshots are in `docs/design/mobile/`). | The limit is a setting, not history; one code path keeps web and phone identical. |
| **2026-11-27** | Daily spend limit PR 2 (domain and API, no UI changes). `safeToSpend` follows the final rule: always a daily figure, (money left − bills) ÷ days from today to the day before the next income or to the month's end; goal saving is still worked out for "For goals" but not subtracted; the result has no `kind` (`nextIncomeDate` is null without income). `packages/domain/src/spend-limit.ts`: the period containing today (runs of N days from `starts_on`; months on `starts_on`'s day, the month's last day when shorter; a today before `starts_on` starts the period today), `everydaySpendingMinor` (expenses − refunds in the profile currency; entries with `recurring_rule_id`, `due_payment_id` or `liability_payment_id`, transfers, voided and other currencies left out; never below 0) and the rolling daily figure. The safety note compares the daily limit × Safe to spend's window days with money left after bills. `heroText`: with a limit, "₹X left of your ₹Y daily limit" (big figure and suffix), the spent bar, a "₹Z over today's limit" line once passed, the note in a separate `note` field (PR 3 and 4 place it under the bar); without, "₹Y a day, until {date}" with "After you pay your bills, you can spend this much each day." then "₹X left today", or the shortfall. Home's spent-today bar uses the same spending definition. If the limit can't be read, Home and the Overview's Safe to spend card fail as for any other part. A limit in another currency than the profile's is ignored. | Final rule as decided; small choices taken where the rule was silent (window days for the note, title kept "Safe to spend today", over-limit line). A refund of a bill paid before the period still lowers spending (the original isn't loaded); total spending never goes below 0. |
| **2026-11-27** | Daily spend limit PR 3 (web, no migration). Transactions header: "Set daily spend limit", or once set "Limit ₹14,000 / week" (`spendLimitLabel`); left out if the limit can't be read, so it never offers "Set" over a saved one. Safe to spend card: a small "Set a daily limit" / "Change limit" link opening the same dialog, and the safety note (`heroText.note`) under the spent bar. Dialog: period as a segmented control (1 day, 1 week, 1 month, Custom with a 2–365 days field), amount, Save, and Remove limit with a confirm step (Keep limit / Remove limit); default period 1 week; the shared schema checks the form in the browser and the shared writer again on the server; input kept on any failed save; Saving… / Removing…, toast on success. A limit in another currency than the profile's shows an info line in the dialog. | Small choices where the brief was silent: default period, the button keeps the "Limit" prefix for every period, the hint says a period change starts a new period today. |
| **2026-11-27** | Daily spend limit PR 4 (phone, no migration). Activity header: "Set daily spend limit", or once set "Limit ₹14,000 / week" (`spendLimitLabel`), left out if the limit can't be read. Home's Safe to spend card: "Set a daily limit" / "Change limit" and the safety note (`heroText.note`) under the spent bar. Both open the route sheet `sheets/spend-limit` (the app's sheet pattern: safe areas, keyboard-avoiding scroll) with the web dialog's fields and wording: period as a segmented control (default 1 week), Number of days for Custom, Amount as a decimal-pad number input, Save, Cancel, Remove limit with a Keep limit / Remove limit confirm step. Shared schema in the sheet, shared `saveSpendLimit` / `removeSpendLimit` behind it; any failed save (offline included) keeps the input. The saved limit is read in the Activity store (`loadSpendLimit`) and again when the sheet opens. | Small choices: the number input rather than the ds keypad (as every other phone sheet); the remove confirm is in the sheet, not a system alert (works on Expo web and in E2E); button labels may wrap on 320pt screens. |
| **2026-11-28** | Flaky web PWA kill-switch E2E fixed (backlog, PR #103), test only, no app change. The kill switch is registered after `networkidle` on `/sign-in`, so no prefetch is in flight through the old worker when it installs (Chrome otherwise left it waiting). | The safety feature's test fails only when the kill switch is broken; no retries hide it. |
| **2026-11-28** | Overview Money left card (owner, in the spend limit PR 4): a change line like the other two cards, "vs same day last month". Money left is a balance, so it compares with the balance at the end of the same day last month (31 Mar with 28/29 Feb), from `account_balances_at` summed over money accounts in the profile currency (`moneyLeftFromBalances`, `loadMoneyLeftOn`); "— … (nothing to compare)" when that was 0 (no account open then). If the read fails, the line is left out rather than shown wrong. | Singular "day": a balance on one day, not totals over days. |
| **2026-11-28** | Add on the phone (13b PR 2, no migration). `/add` is a full-screen modal on both platforms: Expense / Income / Transfer, the amount on the ds keypad, 4×2 category (or income source) tiles in the person's list order with the latest expense's category first (`lastExpenseCategoryId`, read by the existing latest-expense query) and More when there are over 8, the account row ("Paid from", "Received into", "From" / "To") with the balance before → after (shared `previewDraft`) and an account picker listing balances now, the runs-short warning ("With this, Rent on 3 Dec leaves you ₹3,000 short in HDFC Bank", or "already short"; `runsShortAfterDraft` on Home's bills from `loadHomeData`, left out if Home can't load), Today and Add a note chips, payment mode for bank expenses, and one primary "Save ₹1,250 expense". The category is not preselected (the last-used one is only first). Cards stay out of "Paid from" on the phone, as before. Offline (owner): a failed save says "Couldn't reach the server. Check your connection and try again." and keeps everything typed, in every phone sheet through `useSave` (also Recurring's quick actions, archiving an account, and Settings), never "Your session has ended". | The shared writers check the session first, and offline that check fails; `backendUnreachable` tells the two apart. |
| **2026-11-28** | Add on the phone: PR 3 (owner review of #104, no migration). The last-used category is shown first but not preselected (approved). Credit cards are offered in "Paid from" for expenses (and "Refunded to" on a refund's edit), as on the web: the row shows what is owed before → after ("owed ₹6,000 → owed ₹42,000"), the web's 80% / over-limit note, never the runs-short warning; switching to income or transfer clears a card. Today and Add a note sit in one compact row directly above the keypad (48px keys instead of 56px), so at 390×844 they are on screen without scrolling on expense and income, with the runs-short warning above them; the date and the note open in small sheets. Recurring confirm leaves the occurrence being paid out of Home's bills for the warning (`billsWithout`). | Replaces PR 2's "Cards stay out of Paid from on the phone". |
| **2026-11-28** | Activity on the phone (13b PR 4, no migration). Own header "Activity" with Search (opens a field; search covers all time and the month chips show "All time"; a month chip ends the search) and Import UPI (a "coming in a later update" toast until PR 5's sheet). Month chips (this month and five before) and Pick a month (a year of months; none after this one; an older pick is added as a chip). Money in / Money out tiles in whole rupees, "Net +₹X" as the shown in minus the shown out, the savings rate in whole percent and "+N pts vs <month before>" (left out when there is nothing to compare). All / Spent / Received / Transfers and More filters (Refunds only, category, account incl. cards, show voided, custom dates; applied with Show results; the chip shows the count). Day groups as cards with the day's total ("+₹80,000 · −₹1,600", exact; none while the day may continue on the next page), Edited and Voided tags, Load more (50 a page). States: skeleton, no entries yet, nothing in a month, no matches with Clear filters, offline or error with Try again, and offline over a loaded list a banner with the time it was loaded. Pull to refresh; coming back to the tab reloads too. The daily spend limit and Recurring are two small chips under the header. A failed refresh of the transactions store now keeps what was shown. Add (owner, #105): the amount sticks to the top of the scrolling rows, and the card limit note is one line ("84% of Travel's limit", `cardLimitNote`); the web keeps its sentence. | Percentages in integer maths (no Intl) for Hermes. |
| **2026-11-28** | Activity on the phone: PR 5 (13b, no migration). Swipe a row left for Edit (opens `/add?id`) and Void (opens the entry at its void step, so the reason, the one-way warning and the idempotency key are the existing ones); React Native's own `PanResponder` (gesture-handler is only a transitive dependency of expo-router, and its swipeable needs reanimated and a root wrapper). Voided rows don't swipe; one row is open at a time; tapping an open row closes it. Edit and Void are also accessibility actions on the row. Import UPI (Activity header and Home's quick action) opens a sheet: "Import UPI is on the web for now" and Open on the web (`expo-web-browser`, `EXPO_PUBLIC_WEB_URL` + `/transactions/import/upi`). Owner review of #106: category tile names wrap to two lines and keep one weight when selected; a single word of 12+ letters (Entertainment, Subscription) is 11px, below the 12px minimum, on the owner's "shrink slightly if needed" (at 12px "Entertainment" is wider than the tile at 390pt). Add's gaps are tighter so the Paid from row is whole above the keypad panel at 390×844. A fully loaded day with nothing in or out (only transfers or voided entries) shows "₹0" ("No money in or out"); only a day that may continue on the next page has no total. | Owner review of #106; the approved 13b plan. |
| **2026-11-28** | Sprint 13c plan (owner): Plan is one scrolling tab of sections (Net worth, Budgets, Goals, Loans & dues, Bills that repeat, Investments), each a summary card opening its own screen; every figure from the web's loaders and views. No migration. Budget warning at the domain's 80% (`budgetStatus`), not the design spec's 90%, so web and phone match. The even-spend mark is phone only for now (Backlog for the web). "What if I save ₹X more": an "Ask Roma" link per goal, hidden until 13d; no calculator on the phone. Loan statement import and card PDF import stay on the web behind "Open on the web". No Plan mockup exports: design-spec §5 and the web phone-width screenshots are the reference. Six PRs (Goals and Bills that repeat combined). `formatUnits` and `formatPriceScaled` no longer use Intl (Hermes), with output identical to the former Intl formatter for en-IN and en-US. Found while planning: there is no money-lent record anywhere (only money borrowed), so the phone shows money borrowed only. | Same figures on web and phone; nothing the user can do on the phone today is lost (Recurring and Income stay). |
| **2026-11-28** | Plan on the phone: PR 2 (13c, no migration). The Plan tab is one scroll: Net worth (the web Overview's card from `netWorth`: total, assets and liabilities, each line with its as-of date and flags, parts that failed, items not included), Budgets (this month's total left or over, spent of budget, the bar with the even-spend mark, "1 over budget · 1 near limit", the three budgets from `planBudgets`; "See all" opens Budgets), then Recurring and a "coming soon" card until PRs 3–6. Each section loads on its own (`useLoaded`), on every visit and on pull to refresh; one that fails says so in its own card with Retry and leaves the others to show. Budgets screen: month chips (this month and 23 ahead, as the web), the total, every category's bar (the even-spend mark this month only; "Carried forward · Since" in later months); a row opens the budget sheet. Budget sheet: the web's fields and wording (Category, Monthly budget, From) plus a "Remove budget" button with a confirm step (the same `setCategoryBudget` with 0, as the web's "0 or blank removes it"). Bars turn the warning colour at the domain's 80% and say the level in words; amounts are exact, as the web shows them. | Same figures as the web; a budget is never shown as within its limit when the domain says near limit. |
| **2026-11-28** | Plan on the phone: PR 3 (13c, no migration). Goals: a Plan section (how many are behind or on track, the three nearest goals with a ring, saved of target and "Save ₹X a month"; "See all" opens Goals), the Goals screen (each goal's ring, saved of target, On track or Behind, "Save ₹X a month", "₹X behind an even pace since you added it", Update saved, Edit, Archive; archived goals with Restore and Delete permanently) and one goal sheet (`sheets/goal`: add a Trip, Vehicle or Other goal with the web's questions and the amount to save shown as it is typed, edit, update saved, archive, delete). House and item-on-EMI goals are planned and edited on the web for now (the phone can still update their saved amount and archive them). "Ask Roma" per goal is built but hidden until 13d (`SHOW_ASK_ROMA`). **On track / Behind (rule chosen while building; owner to confirm):** `goalPace` in `packages/domain`: an even pace from the month the goal was added (in the profile's time zone) to its target month, both counted; only whole months gone count, so a goal is never behind in the month it was added; behind when the saved amount is under target × months gone ÷ months in the plan (rounded once, half away from zero); once the target month has passed the whole target is expected; no target date → no pace (no tag); saved in full → no tag ("Saved in full"). Bills that repeat: chips from the Recurring page's own view (`planBills`: due, overdue first, then coming up), each with its next date ("Overdue · 25 Nov", "Today", "Tue, 2 Dec"); a due chip has Confirm (`/add?ruleId`) and Skip (the skip sheet); others open the recurring item; "See all" opens Recurring; income that repeats shows too, as on the web's Upcoming. The phone's Recurring edit sheet shows the web's restart hint on an Ended item. Owner fixes from the #109 screenshots: (1) budget bars red (warning) only when over budget, amber (`cautionFill`, the web's chartAmber) from 80% to under 100%; the "Near limit" tag is peach with amber text (new token `caution` #8a5600, AA on peach and white) and "Over budget" is a solid red tag, so the two never look alike; the words stay; (2) budgets ordered over budget, near limit, then the rest, each by share used (`budgetsByNeed`, Plan card and Budgets screen alike), other-currency budgets last; (3) Plan's header is Activity's pattern (title, bell with the same reminders as Home, Settings) and the extra black + is gone (the tab bar's raised + is the only add button; Roma keeps the old top bar until 13d); (4) Net worth subtitle "What you own minus what you owe, today."; (5) amounts in phone forms (budget sheet, goal sheets) show the ₹ sign and Indian grouping as typed (`MoneyField`; only digits and one point can be typed). E2E: one goal's "added" time is moved back on CI's local database only (`apps/mobile/e2e/fixtures/backdate-goal.sql`, `E2E_DB_URL` set by the mobile CI job), so a real "Behind" is tested and shown. | Same figures as the web; a level or pace is always said in words; red means over. |
| **2026-11-28** | Money lent (owner, approved as a feature; not built yet). Scheduled after 13c PR 3 (Goals and Bills that repeat) and before the 13c Loans PR, so the phone's Loans & dues screen includes it from the start. Needs a migration: plan and SQL reviewed before building. Rules: (1) lending money (e.g. ₹5,000 to Rahul from HDFC Bank on 28 Nov, to be returned by 15 Dec) lowers the source account's balance but is not an expense; (2) the amount still owed shows as "Owed to you" and counts as an asset in net worth; (3) money received back, in part or in full, goes into the chosen account and raises its balance but is not income; (4) each loan shows the person, the amount, the date given, the expected return date, the amount received so far and the amount still owed; it shows in Coming up and the bell near the return date, and as overdue after it; (5) the person can mark a loan settled, or mark the remaining amount "won't get it back"; only then does that remaining amount count as a loss (an expense); (6) Safe to spend and the daily figure drop when money is lent, because the account balance drops (no special rule). | Lent money is neither spending nor income until it is written off; net worth stays right while it is owed. |
| **2026-11-29** | Money lent (owner, plan and SQL approved with changes). Model: each lending owns an internal account of kind `lent` (balance = still owed; opens 1970-01-01 at 0 so the lending date can be edited); lending is a transfer from a bank, cash or other account, money back a transfer into one, "won't get it back" an expense on the lent account in the system category "Money not returned" (`money_not_returned`). Tables `lendings` and `lending_events` point at their live ledger entries (amounts and dates live only there); view `lending_progress` (owed = lent − received − written off = the lent account's balance). Eight invoker functions (`lend_money`, `update_lending`, `edit_lending_money`, `receive_lent_money`, `edit_lent_receipt`, `write_off_lending`, `void_lending_event`, `remove_lending`), request keys, edits by void and replace (`replaces_id`), removal by void. Owner change: no helper functions a client could call (they are written out in each function; pgTAP proves authenticated can call exactly the eight). Guards with their own setting `fin_creador.lending_write` refuse any other write touching a lent account (FC068), including from the loan, card and borrowing functions. Codes FC068–FC074. Answers: "Mark settled" = record the rest as received into a chosen account (status turns settled by itself); money after "won't get it back" needs the undo first (FC073), shown in the UI as one-tap "Undo 'won't get it back'"; lending today lowers today's remaining amount at once without counting as spending anywhere, and lending and write-offs never count toward the daily spend limit; the bell: due today, tomorrow, overdue (as other dues); Coming up "Due back" rows are never subtracted from Safe to spend; no relationship field; more than was lent is refused (FC069). Lent accounts never count where money accounts do (Total available, pickers, Income page, Safe to spend and Home, net worth except "Owed to you", CSV export, statement import, Roma): unit checks in the DB PR, E2E in the web PR and 13c PR 4. Carried into 13c PR 4: "Save ₹X a month" rounded up to whole rupees; "On track" tag in the mint style; the Recurring sheet's dates as "9 Nov 2026" and amounts with ₹ and Indian grouping; an "Overdue" tag on overdue bill chips on Plan. | One source of truth per figure; lent money is neither spending nor income until written off. |
| **2026-11-29** | Loans & EMIs on the phone: 13c PR 4a (no migration; PR 4 split, owner). Plan gets a Loans & dues card (loans owed, how many overdue, the next three dues from `planLoans`; a loan due opens Pay). Loans & dues screen: loans owed ("Loans are not in Total available"), Add loan, Import statement (an "Open on the web" sheet), each loan with owed, the next EMI with Pay EMI, its status in words, the EMIs paid bar, a planned date and the shortfall warning; archived loans with Restore and Delete permanently. Cards, money borrowed, statutory dues and money lent show as one card that opens the web until PR 4b. Loan screen: owed now, EMIs paid, the next EMI (Pay EMI, Will pay later), the facts, Edit, Archive, Link to card (credit card EMIs), the schedule with Pay (next or overdue) and Edit or Void on a payment. One Pay sheet (`sheets/loan-pay`): Paid or Will pay later, the split from the schedule, the paying account and the loan before → after (`payEffect`), the shortfall with Pay anyway (same request key), Remove plan, edit and void a payment. Loan sheet (`sheets/loan`): add in two steps, edit reviewed before saving (owed before → after, EMIs rebuilt; `previewLoanRevision` then `reviseLoan`, as the web's Edit), archive, delete, link to card. All writes through the existing shared writers; rates written without Intl. The 13c PR 4 carry-overs (Save ₹X rounding, On track mint tag, Recurring sheet dates, Overdue tag on bill chips) go with PR 4b. | Same figures and wording as the web; a loan's status is always said in words. |
| **2026-11-29** | Money lent on the phone: 13c PR 4b (no migration). Loans & dues gets an "Owed to you" section (the web's box, same wording): the total, Lend money, open lendings by return date with Due soon / Overdue, lent, expected back, received and still owed, Received money; a tap opens the details (money received with Edit and Remove, Won't get it back, Edit, Remove); settled and written off behind "Show". One sheet `sheets/lent` for Lend (with "Lend anyway"), Received money ("Received the rest"), Edit, a receipt's Edit and Remove, Won't get it back, Undo and Remove; the return date is optional behind a switch. The Edit order (money first unless the new lent date is after the return date) moved from the web action into the shared `editLending`, used by both. Plan's Loans & dues card shows an "Owed to you" line; Home's Coming up shows at most 3 Due back / Overdue rows under the bills (never subtracted), each opening Received money; the bell's Money lent rows open Received money. Activity: lent entries show "HDFC Bank → Rahul (lent)" with no swipe, Edit or Void; their details link to Money lent. Carry-overs: "Save ₹X a month" rounded up to whole rupees; "On track" in a mint tag (new `positive` tone); the Recurring sheet's amount with ₹ and grouping and its start date as "9 Nov 2026"; an Overdue (or Missed) tag on past-due bill chips on Plan. Cards, money borrowed and statutory dues still open the web. | Same figures and wording as the web; lent money changes only from Money lent. |
| **2026-11-29** | Cards, money borrowed and statutory dues on the phone: 13c PR 5 (no migration). Loans & dues gets "Card dues" (each card: owed, in credit, latest bill, the badge in words, the limit bar with "Near limit" / "Over limit", "Add your … statement"; Pay, Statement, Import PDF on the web; a tap shows the facts, Will pay later, Edit, Archive once zero, Delete when it has no history, statements with Delete, payments with Edit and Void), "Borrowed from people" (still owed of borrowed, the next due, Repay, "Add details"; a tap shows the facts, the return plan, each instalment with Pay and Will pay later, Edit return plan, Edit details, Archive once repaid, Delete, payments) and "Tax & other dues" (still due, Add due; each due with Pay or Pay the rest; a tap shows the facts, Will pay later, Edit, Archive once paid, Delete when never paid, payments). Archived cards, borrowing and dues each have Show archived with Restore. Sheets `sheets/card` (add, edit, enter statement, delete statement, archive, delete), `sheets/borrowing` (add, details, return plan, archive, delete) and `sheets/statutory` (add, edit, archive, delete). The one Pay sheet (`sheets/loan-pay`, `kind`) now also pays a card (Full, Minimum, Custom or Other amount), money borrowed and a statutory due, plans "Will pay later", and edits or voids their payments, each with the paying account and what is owed before → after and "Pay anyway"; Plan's next dues open it for every kind. The web's wording, figures and shared writers throughout. Card statement PDF import and loan statement import stay on the web. Owner fixes from the 4a/4b screenshots: (1) the loan badge "Paid" meant "this month's EMI is paid", including one said paid when the loan was added (before tracking, so not in the EMIs paid count); renamed "Paid this month" (web and phone) and made exact: only an EMI due this month that is paid or was paid before tracking; (2) money lent shows "Due today" on the return date (as bills), "Due soon" only 1–7 days ahead (shared `lendingTag`, web and phone); (3) Lend money and its Edit, web and phone: Lent to → Amount → Lent from (on the phone with the balance before → after) → Lent on → Expected back → Note. | Same figures and wording as the web; nothing a person can do with a card, borrowing or a due needs the web except PDF import. |
| **2026-11-29** | Investments on the phone: 13c PR 6 (no migration). Plan gets an Investments card (current value, profit or loss, invested and "Prices as of", a line each for Shares, Mutual funds, ETFs and Fixed deposits; "Not included in Total available"). Investments screen (Plan and the avatar menu): All / Shares / MFs / ETFs / FDs, the tab's summary, holdings grouped by type (price label "BSE close" or "NAV" with its date, never "live"; Old or Stale price and Identifier changed in words), each record with Edit and Archive, fixed deposits with maturity date and value, worth today and days left, archived records with Restore and Delete permanently. Sheets `sheets/holding` (search then units, buy price and date with the invested preview; edit; archive; delete) and `sheets/deposit` (the web's fields; maturity date defaults to a year after today because the native picker needs a date). Shared loader, view and writers; percentages without Intl. Owner: EMIs said paid when the loan was added count in the EMIs paid bar (shared `emisPaid` in packages/api; the web shows no such bar today), so it never contradicts "Paid this month". Mobile CI loads the web's fictional instruments fixture for the Investments E2E. | Same figures and wording as the web; a price always shows its date. |
| **2026-11-29** | Money lent on the web (web PR, no migration). Loans & Liabilities: a fourth box "Money lent · Owed to you" (open lendings by return date; settled and written off collapsed), each row person, lent and date, expected back, received, still owed; tags Overdue (after the return date) and Due soon (today to 7 days ahead). Received money has a "Received the rest" button; Edit is one dialog for the person, note and return date and the amount, date and account (the money part first, unless the new date is after the current return date). "Won't get it back" confirms the amount that becomes an expense; the written-off row has "Undo 'won't get it back'". Remove only with nothing received and no write-off. Shortfall: the payments' warning with "Lend anyway". Net worth: an "Owed to you" asset line (lent accounts' balances; a lent account in another currency is listed as "Money lent", never by name); the Reports trend counts it, with an "of which owed to you" column and a note. Coming up: at most 3 "Due back" / "Overdue" rows under the bills, never subtracted; bell and Due soon: due today, tomorrow, overdue, labelled "Money lent", opening Received money. Money lent today lowers "left today" at once ("Includes ₹X you lent today (not spending)"); "won't get it back" (an expense on the lent account) is left out of today's spending and the daily limit (still spending in the month's figures). Activity: "HDFC → Rahul (lent)"; Edit / Void / Refund replaced by "Change in Money lent"; FC068 now has a ledger message for other clients. CSV export names a lent account "Rahul (lent)"; Roma's search names it "Money lent" and never sends its notes. | Small choices where the brief was silent: the 7-day Due soon window, 3 Coming up rows, the one-dialog Edit, write-offs left out of today's spending. |
| **2026-11-29** | Roma bearer auth: 13d PR 2 (no UI, no migration, merged #119). `POST /api/ai/chat` also takes `Authorization: Bearer <access token>` (`lib/ai/chat-auth.ts`): the claims must say a signed-in user (anon key, service-role and other JWTs refused unsent), then `getUser` verifies the token for that same user; a request with the header is judged on it alone (bearer wins over a cookie, never falls back); cookie requests keep the same-origin check; the token is never logged or returned. Roma's response schema (`romaChatResponseSchema`, unknown keys dropped so an older phone build keeps working) is in `packages/schemas`, with a compile-time check that every body the route sends matches; History list, delete one or all and web lookups left are in `packages/api/src/roma`, used by the web. | The phone calls the same route as the web, as the same user under RLS; no second Roma backend. |
| **2026-11-29** | Roma on the phone: 13d PR 3 (no migration, no new env var). New `GET /api/ai/status` (`lib/ai/status.ts`; same callers as the chat route through `lib/ai/route-auth.ts`): the person's opt-in, the server's switch and web lookups left (outcome `disabled` when the server has lookups off; not counted for someone who hasn't turned Roma on). The Roma tab reads it on each visit. Off: what Roma does, the data notice and "Turn on in Settings", which opens Settings on the web until the phone's own toggle (PR 5). Server switch off: "Roma is off right now". On: the opening line and "Try asking" chips; each answer leads with a check card's verdict or the answer's first sentence (`splitVerdict`), then the working table (Figure, Value), the tags (what was read, each period as "1 Nov to 29 Nov 2026") and "Informational only…"; check, tax, knowledge base sources and web estimate cards as on the web; a plan opens on the web until PR 6. Follow-up chips are fixed questions not yet asked in the conversation (no model call) and send on tap. "Roma is thinking…" while a question is out; the phone gives up after 65 s (route `maxDuration` 60 s). Failures keep the question in the box: the route's own message (spend caps, Roma off, unverified), signed out after one session refresh (with Sign in again), timeout, offline and server error each in words. Offline: Send and the chips are off with "You're offline" and Try again. The lookups line is hidden when lookups are off. Header as Activity and Plan, plus New chat. `MAX_QUESTION_CHARS` and Roma's wording (`basisLabels`, `boldParts`, notices) moved to the shared packages; the web re-exports them unchanged. Mobile E2E calls the real route on the mock provider (CI's mobile job builds and starts the web app); the browser-only CORS step is bridged in the test, so the route sends no CORS headers. | Same answers, words and checks as the web; the phone works nothing out itself. |
| **2026-11-29** | Roma History on the phone: 13d PR 4 (no migration, no new env var). History (header icon) lists past conversations newest first with date and plan tag; tap opens one (questions and answer text with tags, from `loadRomaConversationTurns`; cards and plans stay on the web) and a new question continues it; the bin deletes one at once; Delete all asks first. Straight to Supabase under RLS through the shared `packages/api` reads and deletes; no route, no model. Answer text in words: `readableAnswer` turns ISO dates into "1 Nov to 29 Nov 2026" and "1 expenses" into "1 expense" on every new answer (after the checks) and on stored answers when opened, web and phone; `formatDateRange` in `packages/domain` for tags and "Answered on". Owner fixes from #120: the Roma tab has no app top bar (every tab draws its own header; `AppHeader` removed); the chat follows its end so the chips sit above the composer. Approved from #120: chips send at once; questions handed over from other screens wait for Send; "Turn on in Settings" opens the web until PR 5. CI: the mobile job runs beside the 15-min web E2E and takes ~5 min, so no path filter. | One source for dates in Roma's words. |
| **2026-11-29** | Roma settings and hand-overs on the phone: 13d PR 5 (no migration, no new env var). Settings → Roma on the phone, as the web's card: the data notice, "Roma is on/off" with Turn Roma on/off, Terms · Privacy Policy, and while on the descriptions consent ("Allow descriptions" / "Stop sending descriptions", "allowed on 1 Nov 2026"); straight to `profiles` under RLS, the `profiles_roma_consent` trigger stamps the consent and clears it when Roma is turned off. "Turn on in Settings" on Roma's off state opens the phone's Settings; coming back re-reads the status. Each goal's "Ask Roma" opens the Roma tab in a new chat with "What if I save more each month for <goal>?" in the box, waiting for Send; Home's Ask Roma opens the tab with an empty box (an in-memory hand-over, `lib/roma-handover.ts`, taken when the tab gains focus; a goal returns to the open tabs with `dismissTo`, since a route param from a pushed screen stacked a second tab navigator). Greeting "I’m Roma, your Intelligent Finance Agent." on web and phone. Dates at the source: tools give dates in words beside ISO (`in_words` on periods, `date_in_words` on entries, due and statement dates, net-worth dates; today in the context line) and the prompt says to write dates in words; `readableAnswer` stays as the safety net. Terms and privacy addresses moved to `packages/api` (`site.ts`), the web re-exports them. | One switch, the same words and rules on web and phone. |
| **2026-11-30** | Roma plans on the phone: 13d PR 6 (no migration, no new env var). The plan schema moved to `packages/schemas` (`roma-plan.ts`) and the intake, the goal prefill, the plan wording, the web-price wording and the decimal helpers to `packages/api` (`roma/`); the web re-exports them unchanged. Plan wording has no Intl (months from `packages/domain`). On the phone a plan question opens the intake (each question skippable; the lookups left from `/api/ai/status`; "Continue from my records only"), "Make the plan" sends the plan through the same route; the answer shows the web's summary card and opens the plan in a sheet (verdict card, figures, ways to make it fit, cost lines with prices and pages, shortlist with "Pick this model", data sources). "Create travel goal" / "Create goal" opens the 13c goal sheet prefilled by the shared `goalFromPlan`, linked to the plan's turn on save; a house goal opens the web. Plans in reopened History conversations and Save as PDF stay on the web. Web goal "Ask Roma" now fills "What if I save more each month for <goal>?" (shared `romaGoalQuestion`). `EXPO_PUBLIC_WEB_URL` must be a web app on the dev project (the Mac's local web app at its Wi-Fi address, or a Vercel Preview), documented in `docs/setup.md`. | One plan, one prefill and the same words on web and phone. |
