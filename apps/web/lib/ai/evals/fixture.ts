import type { UserClient } from "@fin-creador/api"
import { cashFlowReport, monthStart } from "@fin-creador/domain"

// The Roma eval person (15a-2b): fictional demo records, the same for every run. Extends the
// 14.8a speed harness's records (one bank, last month's totals, three categories, a car loan)
// with a fund, a fixed deposit and a goal. No real person's data. The page loaders are stubbed
// (the runner passes its vi.mock'd loaders in); tools and their domain maths run for real.
//
// What the records say (and what the eval cases expect):
//   today 8 Dec 2026, INR, Asia/Kolkata
//   Demo Bank ₹3,06,891 (the only account in Total available)
//   November: income ₹95,000, spent ₹61,000 (64.2% of income); December so far: spent ₹8,200
//   categories (the period asked): Rent ₹25,000, Food ₹12,500, Travel ₹4,000
//   Demo car loan: ₹4,00,000 outstanding, EMI ₹12,000 due 10 Dec 2026
//   Demo Index Fund ₹1,50,000, Demo Bank FD ₹1,00,000
//   goal "Emergency fund": ₹3,00,000 by 31 Dec 2027, ₹1,00,000 saved

export const EVAL_TODAY = "2026-12-08"

export type EvalLoaders = {
  loadIncomeData: { mockImplementation: (f: () => unknown) => unknown }
  loadNetWorthData: { mockImplementation: (f: () => unknown) => unknown }
  loadLoansData: { mockImplementation: (f: () => unknown) => unknown }
  buildLoansView: { mockReturnValue: (v: unknown) => unknown }
  loadGoalsData: { mockImplementation: (f: () => unknown) => unknown }
  loadCashFlow: { mockImplementation: (f: () => unknown) => unknown }
}

/** The database client the tools that read directly use (totals, categories, breakdown). */
export function evalClient(): UserClient {
  const summary = (income: number, expense: number) => [
    { currency: "INR", income_minor: income, expense_minor: expense, refund_minor: 0, income_count: 2, expense_count: 30, refund_count: 0, transfer_count: 0 },
  ]
  const breakdown = [
    { kind: "category", currency: "INR", bucket_start: null, category_id: "food", income_minor: 0, expense_minor: 1_250_000 },
    { kind: "category", currency: "INR", bucket_start: null, category_id: "rent", income_minor: 0, expense_minor: 2_500_000 },
    { kind: "category", currency: "INR", bucket_start: null, category_id: "travel", income_minor: 0, expense_minor: 400_000 },
  ]
  const tables: Record<string, unknown[]> = {
    account_opening_moves: [],
    categories: [
      { id: "food", name: "Food", archived_at: null },
      { id: "rent", name: "Rent", archived_at: null },
      { id: "travel", name: "Travel", archived_at: null },
    ],
    accounts: [{ id: "a", kind: "bank", name: "Demo Bank" }],
  }
  const query = (rows: unknown[]) => {
    const chain: Record<string, unknown> = { then: (resolve: (r: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve) }
    for (const m of ["select", "eq", "in", "is", "not", "order", "gte", "lte", "lt", "limit"]) chain[m] = () => chain
    return chain
  }
  return {
    rpc: async (name: string, args: { p_from?: string }) =>
      name === "transaction_summary"
        ? { data: args.p_from?.startsWith("2026-12") ? summary(0, 820_000) : summary(9_500_000, 6_100_000), error: null }
        : name === "dashboard_breakdown"
          ? { data: breakdown, error: null }
          : { data: [], error: null },
    from: (table: string) => query(tables[table] ?? []),
  } as unknown as UserClient
}

/** Points the stubbed page loaders at the demo records. */
export function stubEvalLoaders(api: EvalLoaders) {
  const today = EVAL_TODAY
  const bank = {
    id: "a", kind: "bank", bankType: "savings", name: "Demo Bank", label: "Demo Bank", last4: null, institution: "Demo",
    currency: "INR", openingBalanceMinor: 30_000_000, openingBalanceDate: "2026-01-01", inflowMinor: 9_500_000, outflowMinor: 8_810_900,
    archived: false, lastActivityAt: "2026-12-01T00:00:00Z",
  }
  api.loadIncomeData.mockImplementation(async () => ({ ok: true, data: { currency: "INR", timeZone: "Asia/Kolkata", today, sources: [], entries: [], accounts: [bank] } }))
  api.loadNetWorthData.mockImplementation(async () => ({
    ok: true,
    timeZone: "Asia/Kolkata",
    data: {
      currency: "INR",
      today,
      accounts: {
        accounts: [
          { id: "a", kind: "bank", name: "Demo Bank", currency: "INR", balanceMinor: 30_689_100, archived: false },
          { id: "l", kind: "loan", name: "Demo car loan", currency: "INR", balanceMinor: -40_000_000, archived: false },
        ],
        pendingCapitalised: [],
      },
      investments: {
        holdings: [{ name: "Demo Index Fund", currency: "INR", valueMinor: 15_000_000, priceDate: "2026-12-05", priceAge: "fresh" }],
        deposits: [{ name: "Demo Bank FD", currency: "INR", valueMinor: 10_000_000, matured: false }],
      },
      statutory: [],
    },
  }))
  api.loadLoansData.mockImplementation(async () => ({ ok: true, data: {} }))
  api.buildLoansView.mockReturnValue({
    today,
    currency: "INR",
    loans: [
      {
        name: "Demo car loan",
        typeLabel: "Car loan",
        outstandingMinor: 40_000_000,
        badge: "due",
        loan: { currency: "INR", emiMinor: 1_200_000 },
        next: { dueDate: "2026-12-10", amountMinor: 1_200_000 },
        // The next 12 EMIs, nothing paid in the window.
        items: Array.from({ length: 12 }, (_, i) => ({
          status: "pending",
          notNeeded: false,
          dueDate: monthStart(today, i).replace(/01$/, "10"),
          amountMinor: 1_200_000,
          principalMinor: 900_000,
          payment: null,
        })),
      },
    ],
    longTermOutstandingMinor: 40_000_000,
    shortTerm: { cards: [], borrowings: [], totalOwedMinor: 0 },
    statutory: { dues: [] },
  })
  const goal = {
    id: "g1", type: "emergency", name: "Emergency fund", targetMinor: 30_000_000, savedMinor: 10_000_000, currency: "INR",
    targetDate: "2027-12-31", details: { version: 1 }, archivedAt: null, createdAt: "2026-06-01T00:00:00Z",
  }
  api.loadGoalsData.mockImplementation(async () => ({ ok: true, data: { today, currency: "INR", goals: [goal], budgetRows: [], categories: [], spending: new Map() } }))
  const months = Array.from({ length: 7 }, (_, i) => monthStart(today, i - 6))
  const monthly = months.map((m, i) => ({ month: m, incomeMinor: i < 6 ? 9_500_000 : 0, expenseMinor: i < 6 ? 6_100_000 : 820_000, categories: [] }))
  api.loadCashFlow.mockImplementation(async () => ({ ok: true, data: { today, currency: "INR", report: cashFlowReport(monthly, today), otherCurrencies: [] } }))
}
