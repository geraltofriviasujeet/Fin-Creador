import { describe, expect, it } from "vitest"
import type { UserClient } from "../income/client"
import { loadLoansData, loadLoansDataByTable, loansRowsFromSummary } from "./load"
import { buildLoansView } from "./view"

// Parity (Home 504s, owner 2026-12-09): the Loans view built from home_summary's one answer
// equals the one built from the old table-by-table read, on the same demo rows. The SQL side
// (same rows, filters and order) is supabase/tests/database/home_summary.test.sql.
// Fictional demo data only. ₹1 = 100 paise.

type Row = Record<string, unknown>
type Tables = Record<string, Row[]>
type Filter = (row: Row) => boolean

/** Stand-in for the signed-in user's client: tables answer with their filters applied. */
function fakeClient(tables: Tables, summary: { data: unknown; error: { code: string; message: string } | null }) {
  const calls: string[] = []
  const from = (table: string) => {
    const filters: Filter[] = []
    let window: [number, number] | null = null
    let max: number | null = null
    const rows = () => {
      let r = (tables[table] ?? []).filter((row) => filters.every((f) => f(row)))
      if (window) r = r.slice(window[0], window[1] + 1)
      if (max !== null) r = r.slice(0, max)
      return r
    }
    const builder = {
      select: () => builder,
      eq: (c: string, v: unknown) => (filters.push((row) => row[c] === v), builder),
      in: (c: string, v: unknown[]) => (filters.push((row) => v.includes(row[c])), builder),
      is: (c: string, v: unknown) => (filters.push((row) => (row[c] ?? null) === v), builder),
      not: (c: string, _op: string, v: unknown) => (filters.push((row) => (row[c] ?? null) !== v), builder),
      order: () => builder,
      range: (a: number, b: number) => ((window = [a, b]), builder),
      limit: (n: number) => ((max = n), builder),
      maybeSingle: async () => (calls.push(table), { data: rows()[0] ?? null, error: null }),
      then: (resolve: (a: unknown) => unknown, reject: (e: unknown) => unknown) => {
        calls.push(table)
        return Promise.resolve({ data: rows(), error: null }).then(resolve, reject)
      },
    }
    return builder
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    from,
    rpc: async (fn: string) => {
      calls.push(`rpc:${fn}`)
      if (fn === "user_local_today") return { data: TODAY, error: null }
      if (fn === "home_summary") return summary
      return { data: null, error: { code: "XX000", message: "unexpected" } }
    },
  }
  return { client: client as unknown as UserClient, calls }
}

const TODAY = "2026-12-09"

/** What home_summary answers for these tables (the migration's columns and filters). */
function summaryFrom(t: Tables): Row {
  const live = (r: Row) => (r.voided_at ?? null) === null
  const sums = (id: unknown) => (t.account_balances ?? []).find((b) => b.account_id === id)
  const receiptIds = (t.borrowings ?? []).map((b) => b.receipt_transaction_id).filter(Boolean)
  const liveEvents = (t.lending_events ?? []).filter(live)
  return {
    today: TODAY,
    currency: "INR",
    loans: t.loans ?? [],
    loan_due_items: (t.due_items ?? []).filter((d) => d.loan_id),
    due_payments: (t.due_payments ?? []).filter(live),
    accounts: (t.accounts ?? []).map((a) => ({ ...a, inflow_minor: sums(a.id)?.inflow_minor ?? 0, outflow_minor: sums(a.id)?.outflow_minor ?? 0 })),
    cards: t.credit_cards ?? [],
    card_statements: t.card_statements ?? [],
    short_term_dues: (t.due_items ?? []).filter((d) => d.kind === "card_bill" || d.kind === "borrowing_due"),
    card_bill_progress: t.card_bill_progress ?? [],
    borrowings: t.borrowings ?? [],
    liability_payments: (t.liability_payments ?? []).filter(live),
    liability_payment_accounts: (t.liability_payments ?? []).map((p) => ({ liability_account_id: p.liability_account_id })),
    due_payment_items: (t.due_payments ?? []).map((p) => ({ due_item_id: p.due_item_id })),
    expense_categories: (t.categories ?? []).filter((c) => c.kind === "expense" && c.archived_at === null),
    borrowing_due_progress: t.borrowing_due_progress ?? [],
    borrowing_receipts: (t.transactions ?? []).filter((x) => receiptIds.includes(x.id)).map((x) => ({ id: x.id, counter_account_id: x.counter_account_id })),
    card_accounts_with_entries: (t.credit_cards ?? []).filter((c) => (t.transactions ?? []).some((x) => x.account_id === c.account_id)).map((c) => c.account_id),
    statutory_dues: t.statutory_dues ?? [],
    statutory_items: (t.due_items ?? []).filter((d) => d.kind === "statutory_due"),
    statutory_payments: (t.due_payments ?? []).filter((p) => p.allows_parts === true),
    lending_progress: t.lending_progress ?? [],
    lending_events: liveEvents,
    lending_transactions: (t.transactions ?? []).filter((x) => liveEvents.some((e) => e.transaction_id === x.id)),
  }
}

const account = (id: string, kind: string, name: string, opening: number, archived: string | null = null) => ({
  id,
  kind,
  name,
  currency: "INR",
  opening_balance_date: "2026-01-01",
  opening_balance_minor: opening,
  archived_at: archived,
  created_at: `2026-01-01T00:00:0${id.length % 10}Z`,
})

const EMPTY: Tables = {
  profiles: [{ id: "user-1", currency: "INR" }],
  accounts: [account("hdfc", "bank", "HDFC Bank", 1_00_000_00), account("cash", "cash", "Cash in hand", 2_000_00)],
  account_balances: [{ account_id: "hdfc", inflow_minor: 50_000_00, outflow_minor: 20_000_00 }],
  categories: [{ id: "food", kind: "expense", name: "Food", system_key: null, icon: "utensils", archived_at: null }],
}

const loan = (id: string, accountId: string, archived: string | null) => ({
  id,
  account_id: accountId,
  loan_type: "home",
  type_other: null,
  lender: "Demo Bank",
  nickname: null,
  currency: "INR",
  sanctioned_minor: 20_00_000_00,
  disbursed_minor: 20_00_000_00,
  rate_bps: 900,
  rate_kind: "floating",
  tenure_months: 240,
  start_mode: "ongoing",
  opening_outstanding_minor: 18_00_000_00,
  instalment_months: 200,
  first_due_date: "2026-11-05",
  moratorium_months: 0,
  moratorium_interest: null,
  capitalised_minor: 0,
  emi_estimate_minor: 17_995_00,
  emi_minor: 17_995_00,
  tracking_started_on: "2026-10-20",
  archived_at: archived,
  created_at: `2026-10-20T00:00:0${id.length}Z`,
  card_id: null,
})

const dueItem = (id: string, extra: Row): Row => ({
  id,
  loan_id: null,
  card_statement_id: null,
  borrowing_id: null,
  statutory_due_id: null,
  seq: 1,
  minimum_due_minor: null,
  interest_minor: null,
  pay_from_account_id: null,
  status: "open",
  planned_on: null,
  planned_account_id: null,
  ...extra,
})

const FULL: Tables = {
  ...EMPTY,
  accounts: [
    ...EMPTY.accounts!,
    account("old-bank", "bank", "Old bank", 0, "2026-06-01T00:00:00Z"),
    account("loan-open", "loan", "Home loan", -18_00_000_00),
    account("loan-closed", "loan", "Car loan", 0, "2026-11-30T00:00:00Z"),
    account("card-a", "credit_card", "Travel card", 0),
    account("card-b", "credit_card", "Spare card", 0),
    account("borrow-ravi", "borrowing", "Ravi", 0),
    account("lent-rahul", "lent", "Rahul", 0),
  ],
  account_balances: [
    ...EMPTY.account_balances!,
    { account_id: "loan-open", inflow_minor: 17_995_00, outflow_minor: 0 },
    { account_id: "card-a", inflow_minor: 0, outflow_minor: 4_500_00 },
    { account_id: "borrow-ravi", inflow_minor: 0, outflow_minor: 20_000_00 },
  ],
  loans: [loan("l-open", "loan-open", null), loan("l-closed", "loan-closed", "2026-11-30T00:00:00Z")],
  due_items: [
    dueItem("d-emi-1", { kind: "loan_emi", loan_id: "l-open", seq: 1, due_date: "2026-11-05", amount_due_minor: 17_995_00, status: "paid" }),
    dueItem("d-emi-2", { kind: "loan_emi", loan_id: "l-open", seq: 2, due_date: "2026-12-05", amount_due_minor: 17_995_00 }),
    dueItem("d-emi-3", { kind: "loan_emi", loan_id: "l-open", seq: 3, due_date: "2027-01-05", amount_due_minor: 17_995_00 }),
    dueItem("d-bill", { kind: "card_bill", card_statement_id: "st-1", due_date: "2026-12-20", amount_due_minor: 4_500_00, minimum_due_minor: 500_00 }),
    dueItem("d-ravi", { kind: "borrowing_due", borrowing_id: "b-ravi", due_date: "2027-01-08", amount_due_minor: 20_000_00, interest_minor: 0, pay_from_account_id: "hdfc" }),
    dueItem("d-tax", { kind: "statutory_due", statutory_due_id: "s-tax", due_date: "2026-12-15", amount_due_minor: 50_000_00, pay_from_account_id: "cash" }),
  ],
  due_payments: [
    { id: "p-emi-1", due_item_id: "d-emi-1", account_id: "hdfc", paid_on: "2026-11-05", principal_minor: 4_495_00, interest_minor: 13_500_00, fees_minor: 0, capitalised_minor: 0, voided_at: null, allows_parts: false },
    { id: "p-void", due_item_id: "d-emi-2", account_id: "hdfc", paid_on: "2026-12-01", principal_minor: 1_00, interest_minor: 0, fees_minor: 0, capitalised_minor: 0, voided_at: "2026-12-02T00:00:00Z", allows_parts: false },
    { id: "p-tax", due_item_id: "d-tax", account_id: "old-bank", paid_on: "2026-12-01", principal_minor: 10_000_00, interest_minor: 0, fees_minor: 0, capitalised_minor: 0, voided_at: null, allows_parts: true },
  ],
  credit_cards: [
    { id: "c-a", account_id: "card-a", issuer: "Demo Bank", product: "travel", product_other: null, nickname: "Travel", currency: "INR", limit_minor: 1_00_000_00, statement_day: 20, due_day: 8, opening_owed_minor: 0, tracking_started_on: "2026-10-01", archived_at: null, created_at: "2026-10-01T00:00:00Z" },
    // A card with no statements, dues or entries.
    { id: "c-b", account_id: "card-b", issuer: "Other Bank", product: "other", product_other: "Basic", nickname: null, currency: "INR", limit_minor: 50_000_00, statement_day: 1, due_day: 20, opening_owed_minor: 0, tracking_started_on: "2026-12-01", archived_at: null, created_at: "2026-12-01T00:00:00Z" },
  ],
  card_statements: [
    { id: "st-1", card_id: "c-a", statement_date: "2026-11-20", due_date: "2026-12-20", total_minor: 4_500_00, minimum_minor: 500_00, emi_included_minor: 0, owed_at_statement_minor: 4_500_00, difference_minor: 0 },
  ],
  card_bill_progress: [{ due_item_id: "d-bill", paid_minor: 0 }],
  borrowings: [
    { id: "b-ravi", account_id: "borrow-ravi", lender: "Ravi", relationship: "friends", reason: null, currency: "INR", borrowed_minor: 20_000_00, amount_to_return_minor: 20_000_00, return_on: "2027-01-08", return_plan: "once", instalment_count: 1, repay_from_account_id: "hdfc", received_on: "2026-12-04", receipt_transaction_id: "t-receipt", archived_at: null, created_at: "2026-12-04T00:00:00Z" },
  ],
  borrowing_due_progress: [{ due_item_id: "d-ravi", remaining_minor: 20_000_00, remaining_interest_minor: 0, remaining_principal_minor: 20_000_00 }],
  liability_payments: [],
  statutory_dues: [
    { id: "s-tax", due_type: "income_tax", description: "Advance tax", vehicle_kind: null, issued_state: null, issued_city: null, currency: "INR", amount_minor: 50_000_00, due_date: "2026-12-15", pay_from_account_id: "cash", archived_at: null, created_at: "2026-11-01T00:00:00Z" },
  ],
  lending_progress: [
    { lending_id: "len-1", user_id: "user-1", account_id: "lent-rahul", person: "Rahul", note: null, currency: "INR", created_at: "2026-12-01T00:00:00Z", lent_on: "2026-12-01", from_account_id: "hdfc", expected_on: "2026-12-20", last_received_on: "2026-12-05", received_count: 1, lent_minor: 5_000_00, received_minor: 2_000_00, written_off_minor: 0, written_off_on: null, owed_minor: 3_000_00, status: "open" },
  ],
  lending_events: [{ id: "ev-1", lending_id: "len-1", kind: "received", transaction_id: "t-back", voided_at: null }],
  transactions: [
    { id: "t-receipt", account_id: "borrow-ravi", counter_account_id: "hdfc", amount_minor: 20_000_00, occurred_on: "2026-12-04" },
    { id: "t-back", account_id: "lent-rahul", counter_account_id: "cash", amount_minor: 2_000_00, occurred_on: "2026-12-05" },
    { id: "t-card", account_id: "card-a", counter_account_id: null, amount_minor: 4_500_00, occurred_on: "2026-11-10" },
  ],
}

async function bothWays(tables: Tables) {
  const old = await loadLoansDataByTable(fakeClient(tables, { data: null, error: null }).client)
  const { client, calls } = fakeClient(tables, { data: summaryFrom(tables), error: null })
  const summary = await loadLoansData(client)
  return { old, summary, calls }
}

describe("home_summary parity with the table-by-table read", () => {
  it.each([
    ["no loans, cards, borrowings, dues or lending", EMPTY],
    ["an open and a closed loan, a card with a bill and a card with no dues, a borrowing, a tax due and money lent", FULL],
  ])("%s: identical data and figures", async (_name, tables) => {
    const { old, summary } = await bothWays(tables)
    expect(old.ok).toBe(true)
    expect(summary).toEqual(old)
    if (!old.ok || !summary.ok) return
    expect(buildLoansView(summary.data)).toEqual(buildLoansView(old.data))
  })

  it("the demo rows do reach the view (closed loan kept, card with no dues has no bill)", async () => {
    const { summary } = await bothWays(FULL)
    if (!summary.ok) throw new Error("expected data")
    expect(summary.data.loans.map((l) => [l.id, l.archivedAt !== null, l.balanceMinor])).toEqual([
      ["l-open", false, -18_00_000_00 + 17_995_00],
      ["l-closed", true, 0],
    ])
    expect(summary.data.payments.map((p) => p.id)).toEqual(["p-emi-1", "p-tax"])
    expect(summary.data.accounts.map((a) => [a.id, a.balanceMinor])).toEqual([
      ["hdfc", 1_00_000_00 + 50_000_00 - 20_000_00],
      ["cash", 2_000_00],
    ])
    const { shortTerm, statutory, lendings } = summary.data
    if (!shortTerm || !statutory || !lendings) throw new Error("expected every part")
    const cards = shortTerm.cards
    expect(cards.map((c) => [c.id, c.hasEntries, c.balanceMinor])).toEqual([
      ["c-a", true, -4_500_00],
      ["c-b", false, 0],
    ])
    expect(shortTerm.bills.map((b) => b.statementId)).toEqual(["st-1"])
    expect(shortTerm.borrowings[0]!.receiptAccountId).toBe("hdfc")
    expect(statutory.accountNames).toEqual({ cash: "Cash in hand", "old-bank": "Old bank" })
    expect(lendings.lendings[0]!.receipts[0]!.accountName).toBe("Cash in hand")
  })

  it("is one request where the old read was about thirty", async () => {
    const { calls } = await bothWays(FULL)
    expect(calls).toEqual(["rpc:home_summary"])
    const old = fakeClient(FULL, { data: null, error: null })
    await loadLoansDataByTable(old.client)
    expect(old.calls.length).toBeGreaterThanOrEqual(25)
  })

  it("uses today from the caller when given (one read of today per screen)", async () => {
    const { client } = fakeClient(EMPTY, { data: summaryFrom(EMPTY), error: null })
    const r = await loadLoansData(client, { ok: true, userId: "user-1", today: "2026-12-10" })
    expect(r.ok && r.data.today).toBe("2026-12-10")
  })

  it("falls back to the table-by-table read while home_summary is not deployed", async () => {
    const { client, calls } = fakeClient(FULL, { data: null, error: { code: "PGRST202", message: "not found" } })
    const r = await loadLoansData(client)
    const old = await loadLoansDataByTable(fakeClient(FULL, { data: null, error: null }).client)
    expect(r).toEqual(old)
    expect(calls.length).toBeGreaterThan(1)
  })

  it("any other error, or an answer of the wrong shape, is unavailable (never partial figures)", async () => {
    const failed = fakeClient(FULL, { data: null, error: { code: "57014", message: "timeout" } })
    expect(await loadLoansData(failed.client)).toEqual({ ok: false, reason: "unavailable" })
    const odd = fakeClient(FULL, { data: { ...summaryFrom(FULL), cards: null }, error: null })
    expect(await loadLoansData(odd.client)).toEqual({ ok: false, reason: "unavailable" })
    expect(loansRowsFromSummary([])).toBeNull()
    expect(loansRowsFromSummary(null)).toBeNull()
  })
})
