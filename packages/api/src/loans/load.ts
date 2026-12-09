import { type DueKind, type DueStatus, type LoanRateKind, type LoanStartMode, type LoanType, type MoratoriumInterest, type ReminderReason, MONEY_ACCOUNT_KINDS, isMoneyAccountKind } from "@fin-creador/domain"
import type { Database, Tables } from "../database.types"
import { type TodayOk, type UserClient, userToday } from "../income/client"
import { type ShortTermRows, buildShortTermData, fetchShortTermRows } from "../cards/load"
import { type StatutoryRows, buildStatutoryData, fetchStatutoryRows } from "../statutory/load"
import { type LendingRows, buildLendings, fetchLendingRows } from "../lending/load"
import { type LoansData, type LoansView, buildLoansView } from "./view"
import { accountBalances } from "./writers"
import { allPages } from "../all-pages"

// Loads what the Loans & Liabilities page, the bell and the Overview "Due soon" card need, as
// the signed-in user (RLS: only their own rows).

export type LoansDataLoad = { ok: true; data: LoansData } | { ok: false; reason: "unauthenticated" | "unavailable" }

// A long loan has up to 480 instalments: due items and payments are read in pages.

type Row<T extends keyof Database["public"]["Tables"], K extends keyof Tables<T>> = Pick<Tables<T>, K>

/** Everything the Loans view is built from: home_summary's arrays, or one read per table. */
export type LoansRows = {
  today: string
  currency: string
  loans: Row<"loans", "id" | "account_id" | "loan_type" | "type_other" | "lender" | "nickname" | "currency" | "sanctioned_minor" | "disbursed_minor" | "rate_bps" | "rate_kind" | "tenure_months" | "start_mode" | "opening_outstanding_minor" | "instalment_months" | "first_due_date" | "moratorium_months" | "moratorium_interest" | "capitalised_minor" | "emi_estimate_minor" | "emi_minor" | "tracking_started_on" | "archived_at" | "created_at" | "card_id">[]
  items: Row<"due_items", "id" | "kind" | "loan_id" | "seq" | "due_date" | "amount_due_minor" | "status" | "planned_on" | "planned_account_id">[]
  /** Live due payments (every kind). */
  payments: Row<"due_payments", "id" | "due_item_id" | "account_id" | "paid_on" | "principal_minor" | "interest_minor" | "fees_minor" | "capitalised_minor">[]
  /** Live money accounts, oldest first. */
  accounts: Row<"accounts", "id" | "name" | "currency" | "opening_balance_date">[]
  /** Balance by account id: at least the loans' and the money accounts'. */
  balances: Map<string, number>
  shortTerm: ShortTermRows
  statutory: StatutoryRows
  lending: LendingRows
}

export async function loadLoansData(supabase: UserClient, day?: TodayOk): Promise<LoansDataLoad> {
  const { data, error } = await supabase.rpc("home_summary", undefined, { get: true })
  // The table-by-table read stays until home_summary is on every database (the app can ship
  // before the migration is applied).
  if (error?.code === "PGRST202") return loadLoansDataByTable(supabase, day)
  if (error) return { ok: false, reason: "unavailable" }
  const rows = loansRowsFromSummary(data)
  if (!rows) return { ok: false, reason: "unavailable" }
  return buildLoansData(day ? { ...rows, today: day.today } : rows)
}

/** The old read: one request per table (about 30), kept as the fallback. */
export async function loadLoansDataByTable(supabase: UserClient, day?: TodayOk): Promise<LoansDataLoad> {
  const today = day ?? (await userToday(supabase))
  if (!today.ok) return today
  const rows = await fetchLoansRows(supabase, today)
  return rows ? buildLoansData(rows) : { ok: false, reason: "unavailable" }
}

async function fetchLoansRows(supabase: UserClient, day: TodayOk): Promise<LoansRows | null> {
  const [profile, loans, items, payments, accounts, shortTerm, statutory, lending] = await Promise.all([
    supabase.from("profiles").select("currency").eq("id", day.userId).maybeSingle(),
    supabase
      .from("loans")
      .select(
        "id, account_id, loan_type, type_other, lender, nickname, currency, sanctioned_minor, disbursed_minor, rate_bps, rate_kind, tenure_months, start_mode, opening_outstanding_minor, instalment_months, first_due_date, moratorium_months, moratorium_interest, capitalised_minor, emi_estimate_minor, emi_minor, tracking_started_on, archived_at, created_at, card_id",
      )
      .order("created_at"),
    allPages((from, to) =>
      supabase
        .from("due_items")
        .select("id, kind, loan_id, seq, due_date, amount_due_minor, status, planned_on, planned_account_id")
        .not("loan_id", "is", null)
        .order("due_date")
        .order("id")
        .range(from, to),
    ),
    allPages((from, to) =>
      supabase
        .from("due_payments")
        .select("id, due_item_id, account_id, paid_on, principal_minor, interest_minor, fees_minor, capitalised_minor")
        .is("voided_at", null)
        .order("id")
        .range(from, to),
    ),
    supabase.from("accounts").select("id, name, currency, opening_balance_date").in("kind", [...MONEY_ACCOUNT_KINDS]).is("archived_at", null).order("created_at"),
    fetchShortTermRows(supabase),
    fetchStatutoryRows(supabase),
    fetchLendingRows(supabase),
  ])
  if (profile.error || !profile.data || loans.error || !loans.data || !items || !payments || accounts.error || !accounts.data || !shortTerm || !statutory || !lending) {
    return null
  }
  const balances = await accountBalances(supabase, [...loans.data.map((l) => l.account_id), ...accounts.data.map((a) => a.id)])
  if (!balances) return null
  return {
    today: day.today,
    currency: profile.data.currency,
    loans: loans.data,
    items,
    payments,
    accounts: accounts.data,
    balances,
    shortTerm,
    statutory,
    lending,
  }
}

type SummaryAccount = Row<"accounts", "id" | "kind" | "name" | "currency" | "opening_balance_date" | "opening_balance_minor" | "archived_at"> & {
  inflow_minor: number
  outflow_minor: number
}

const SUMMARY_ARRAYS = [
  "loans",
  "loan_due_items",
  "due_payments",
  "accounts",
  "cards",
  "card_statements",
  "short_term_dues",
  "card_bill_progress",
  "borrowings",
  "liability_payments",
  "liability_payment_accounts",
  "due_payment_items",
  "expense_categories",
  "borrowing_due_progress",
  "borrowing_receipts",
  "card_accounts_with_entries",
  "statutory_dues",
  "statutory_items",
  "statutory_payments",
  "lending_progress",
  "lending_events",
  "lending_transactions",
] as const

/**
 * home_summary's answer (migration 20261211120000) as the rows the table-by-table read gives:
 * the same columns, filters and order. Null when it is not the expected shape.
 */
export function loansRowsFromSummary(json: unknown): LoansRows | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- checked key by key below
  const s = json as Record<string, any>
  if (typeof s.today !== "string" || typeof s.currency !== "string") return null
  if (!SUMMARY_ARRAYS.every((k) => Array.isArray(s[k]))) return null
  const accounts = s.accounts as SummaryAccount[]
  const balances = new Map(accounts.map((a) => [a.id, a.opening_balance_minor + a.inflow_minor - a.outflow_minor]))
  const names = accounts.map((a) => ({ id: a.id, name: a.name }))
  return {
    today: s.today,
    currency: s.currency,
    loans: s.loans,
    items: s.loan_due_items,
    payments: s.due_payments,
    accounts: accounts
      .filter((a) => isMoneyAccountKind(a.kind) && a.archived_at === null)
      .map((a) => ({ id: a.id, name: a.name, currency: a.currency, opening_balance_date: a.opening_balance_date })),
    balances,
    shortTerm: {
      cards: s.cards,
      statements: s.card_statements,
      dues: s.short_term_dues,
      progress: s.card_bill_progress,
      borrowings: s.borrowings,
      payments: s.liability_payments,
      allPayments: s.liability_payment_accounts,
      billPayments: s.due_payment_items,
      categories: s.expense_categories,
      borrowingProgress: s.borrowing_due_progress,
      balances,
      receipts: s.borrowing_receipts,
      cardAccountsWithEntries: s.card_accounts_with_entries,
      names,
    },
    statutory: { dues: s.statutory_dues, items: s.statutory_items, history: s.statutory_payments, names },
    lending: { currency: s.currency, progress: s.lending_progress, events: s.lending_events, txs: s.lending_transactions, names },
  }
}

export function buildLoansData(rows: LoansRows): LoansDataLoad {
  const lendings = buildLendings(rows.lending)
  if (!lendings.ok) return lendings
  const shortTerm = buildShortTermData(rows.shortTerm)
  const statutory = buildStatutoryData(rows.statutory)
  const { balances } = rows
  return {
    ok: true,
    data: {
      today: rows.today,
      currency: rows.currency,
      loans: rows.loans.map((l) => ({
        id: l.id,
        accountId: l.account_id,
        loanType: l.loan_type as LoanType,
        typeOther: l.type_other,
        lender: l.lender,
        nickname: l.nickname,
        currency: l.currency,
        sanctionedMinor: l.sanctioned_minor,
        disbursedMinor: l.disbursed_minor,
        rateBps: l.rate_bps,
        rateKind: l.rate_kind as LoanRateKind,
        tenureMonths: l.tenure_months,
        startMode: l.start_mode as LoanStartMode,
        openingOutstandingMinor: l.opening_outstanding_minor,
        instalmentMonths: l.instalment_months,
        firstDueDate: l.first_due_date,
        moratoriumMonths: l.moratorium_months,
        moratoriumInterest: l.moratorium_interest as MoratoriumInterest | null,
        capitalisedMinor: l.capitalised_minor,
        emiEstimateMinor: l.emi_estimate_minor,
        emiMinor: l.emi_minor,
        trackingStartedOn: l.tracking_started_on,
        archivedAt: l.archived_at,
        createdAt: l.created_at,
        balanceMinor: balances.get(l.account_id) ?? 0,
        cardId: l.card_id,
      })),
      dueItems: rows.items.flatMap((d) =>
        d.loan_id
          ? [
              {
                id: d.id,
                kind: d.kind as DueKind,
                loanId: d.loan_id,
                seq: d.seq,
                dueDate: d.due_date,
                amountDueMinor: d.amount_due_minor,
                status: d.status as DueStatus,
                plannedOn: d.planned_on,
                plannedAccountId: d.planned_account_id,
              },
            ]
          : [],
      ),
      payments: rows.payments.map((p) => ({
        id: p.id,
        dueItemId: p.due_item_id,
        accountId: p.account_id,
        paidOn: p.paid_on,
        principalMinor: p.principal_minor,
        interestMinor: p.interest_minor,
        feesMinor: p.fees_minor,
        capitalisedMinor: p.capitalised_minor,
      })),
      accounts: rows.accounts.map((a) => ({
        id: a.id,
        name: a.name,
        currency: a.currency,
        balanceMinor: balances.get(a.id) ?? 0,
        openingBalanceDate: a.opening_balance_date,
      })),
      shortTerm: shortTerm.data,
      shortTermHistory: shortTerm.history,
      statutory,
      lendings: lendings.data,
    },
  }
}

/** One line in the bell: serialisable, no account names or digits. */
export type BellReminder = {
  id: string
  /** The loan, card or person owed. */
  name: string
  label: string
  dueDate: string | null
  amountMinor: number | null
  currency: string
  reason: ReminderReason | "statement"
  daysOverdue: number
  /** Money lent due back: the lending to record money received on (the phone bell opens it). */
  lendingId?: string | null
}

/** The bell's reminders (the same list as Due soon), or null when they can't be loaded. */
export async function loadBellReminders(supabase: UserClient): Promise<BellReminder[] | null> {
  const data = await loadLoansData(supabase)
  if (!data.ok) return null
  return bellReminders(buildLoansView(data.data))
}

/** The bell's lines from a built Loans view (the phone's Home builds the view once). */
export function bellReminders(view: LoansView): BellReminder[] {
  return view.reminders.map((r) => ({
    id: r.id,
    name: r.name,
    label: r.label,
    dueDate: r.dueDate,
    amountMinor: r.amountMinor,
    currency: r.currency,
    reason: r.reason,
    daysOverdue: r.daysOverdue,
    lendingId: r.lendingId ?? null,
  }))
}
