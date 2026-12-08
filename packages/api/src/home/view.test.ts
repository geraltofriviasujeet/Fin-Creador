import { describe, expect, it } from "vitest"
import { type GoalRecord, buildGoalsView } from "../goals/view"
import { type DueRecord, type LoanRecord, buildLoansView } from "../loans/view"
import type { RecurringRule } from "../recurring/view"
import type { SpendLimit } from "../spend-limit/load"
import type { LedgerAccount, LedgerCategory, TransactionsContext } from "../transactions/types"
import { lending } from "../lending/test-lending"
import { heroText, lentTodayLine, shortWarnings } from "./text"
import type { HomeSipData } from "../investments/sips"
import { HOME_COMING_UP_LIMIT, type HomeInput, type TodayEntry, buildHome, homeAccounts } from "./view"

// Worked examples from docs/sprint-plan.md, "Safe to spend rule (approved 2026-11-23)",
// through the Home builder (live balances with today's spending added back, bills from recurring rules, goal plans).
const today = "2026-11-23" // Monday
const R = (rupees: number) => rupees * 100

const account = (id: string, over: Partial<LedgerAccount> = {}): LedgerAccount => ({
  id, kind: "bank", bankType: "savings", label: id, currency: "INR", openingBalanceMinor: 0, openingBalanceDate: "2026-11-01",
  inflowMinor: 0, outflowMinor: 0, archived: false, ...over,
})
const category = (id: string, name: string, kind: LedgerCategory["kind"] = "expense"): LedgerCategory => ({
  id, kind, name, icon: id, archived: false, defaultAccountId: null, key: null,
})
const rule = (id: string, over: Partial<RecurringRule> = {}): RecurringRule => ({
  id, type: "expense", amountMinor: 0, currency: "INR", accountId: "savings", counterAccountId: null, categoryId: "bills",
  paymentMode: null, note: null, frequency: "monthly", startDate: "2026-01-01", endDate: null, archived: false, ...over,
})
const entry = (id: string, over: Partial<TodayEntry>): TodayEntry => ({
  id, type: "expense", amountMinor: 0, currency: "INR", occurredOn: today, accountId: "savings", counterAccountId: null,
  categoryId: "food", voided: false, recurringRuleId: null, paymentId: null, ...over,
})
const goal = (over: Partial<GoalRecord> = {}): GoalRecord => ({
  id: "emergency", type: "emergency", name: "Emergency fund", targetMinor: R(12_000), savedMinor: R(8_000), currency: "INR", // ₹4,000 left over two months: ₹2,000 a month
  targetDate: "2026-12-15", details: {}, archivedAt: null, createdAt: "2026-01-01T00:00:00Z", ...over,
})

const categories = [category("bills", "Bills"), category("food", "Food"), category("rent", "Rent"), category("salary", "Salary", "income")]
const salary = rule("salary", { type: "income", amountMinor: R(85_000), categoryId: "salary", note: "Salary" })
// Electricity 25 Nov, phone 28 Nov, internet 30 Nov; October's are paid.
const monthlyBills = [
  rule("electricity", { amountMinor: R(2_400), startDate: "2026-01-25", note: "Electricity" }),
  rule("phone", { amountMinor: R(600), startDate: "2026-01-28", note: "Phone" }),
  rule("internet", { amountMinor: R(1_000), startDate: "2026-01-30", note: "Internet" }),
]
const paidOctober = { electricity: "2026-10-25", phone: "2026-10-28", internet: "2026-10-30" }

function input({
  accounts,
  rules,
  posted = {},
  todayEntries = [],
  goals = [goal()],
  spending = new Map<string, number>(),
  hasEntries = true,
  spendLimit = null,
  earlierEntries = [],
  on = today,
}: {
  accounts: LedgerAccount[]
  rules: RecurringRule[]
  posted?: Record<string, string>
  todayEntries?: TodayEntry[]
  goals?: GoalRecord[]
  spending?: Map<string, number>
  hasEntries?: boolean
  spendLimit?: SpendLimit | null
  earlierEntries?: TodayEntry[]
  /** The day (noon in India); default 23 Nov. */
  on?: string
}): HomeInput {
  const context: TransactionsContext = {
    today: on, currency: "INR", timeZone: "Asia/Kolkata", accounts, loanAccounts: [], cardAccounts: [], categories,
    lastExpenseAccountId: null, lastExpenseCategoryId: null, hasEntries,
  }
  return {
    now: new Date(`${on}T06:30:00Z`),
    name: "Asha Rao",
    context,
    recurring: {
      rules,
      progress: new Map(Object.entries(posted).map(([id, d]) => [id, { lastPostedOn: d, lastSkippedOn: null }])),
    },
    loans: buildLoansView({ today: on, currency: "INR", loans: [], dueItems: [], payments: [], accounts: [] }),
    goals: buildGoalsView({ today: on, currency: "INR", goals, budgetRows: [], categories: [], spending }),
    spending,
    todayEntries,
    spendLimit,
    earlierEntries,
  }
}

// Example 1: ₹38,500 savings (₹1,200 spent from it today) and ₹3,500 cash.
const example1 = () =>
  input({
    accounts: [account("savings", { label: "HDFC Savings", openingBalanceMinor: R(38_500), outflowMinor: R(1_200) }), account("cash", { kind: "cash", bankType: null, label: "Cash", openingBalanceMinor: R(3_500) })],
    rules: [salary, ...monthlyBills],
    posted: paidOctober,
    todayEntries: [entry("lunch", { amountMinor: R(1_200) })],
  })

describe("buildHome: Safe to spend", () => {
  it("example 1 (final rule): (₹42,000 − ₹4,000) ÷ 8 = ₹4,750 a day until 1 Dec, ₹3,550 left today", () => {
    const home = buildHome(example1())
    expect(home.safe.moneyLeftMinor).toBe(R(42_000)) // today's ₹1,200 is added back: "left today" subtracts it
    expect(home.safe.billsMinor).toBe(R(4_000))
    expect(home.safe.goalSavingMinor).toBe(R(2_000)) // shown as For goals, not subtracted
    expect(home.safe.nextIncomeDate).toBe("2026-12-01")
    expect(home.safe.days).toBe(8)
    expect(home.safe.dailyMinor).toBe(R(4_750))
    expect(home.safe.leftTodayMinor).toBe(R(3_550))
    expect(home.safe.shortAccounts).toEqual([])
    expect(home.limit).toBeNull()
  })

  it("example 1 with no income date: to the month's end, the same ₹4,750 a day", () => {
    const home = buildHome({ ...example1(), recurring: { rules: monthlyBills, progress: example1().recurring.progress } })
    expect(home.safe.nextIncomeDate).toBeNull()
    expect(home.safe.lastDay).toBe("2026-11-30")
    expect(home.safe.availableMinor).toBe(R(38_000))
    expect(home.safe.dailyMinor).toBe(R(4_750))
  })

  it("example 5: ₹0 a day, ₹3,000 short before 1 Dec, HDFC Savings named with the rent", () => {
    const home = buildHome(
      input({
        accounts: [account("savings", { label: "HDFC Savings", openingBalanceMinor: R(9_000) })],
        rules: [salary, rule("rent", { amountMinor: R(12_000), startDate: "2026-01-28", categoryId: "rent" })],
        posted: { rent: "2026-10-28" },
        goals: [],
      }),
    )
    expect(home.safe.dailyMinor).toBe(0)
    expect(home.safe.shortMinor).toBe(R(3_000))
    expect(home.safe.shortAccounts).toEqual([
      expect.objectContaining({ accountName: "HDFC Savings", bill: expect.objectContaining({ name: "Rent", dueDate: "2026-11-28" }), shortAfterBillMinor: R(3_000) }),
    ])
  })

  it("payday: salary posted from the rule today counts in money left", () => {
    const home = buildHome(
      input({
        accounts: [account("savings", { openingBalanceMinor: R(6_200), inflowMinor: R(85_000), outflowMinor: R(500) })],
        rules: [{ ...salary, startDate: "2026-01-23" }],
        todayEntries: [entry("pay", { type: "income", amountMinor: R(85_000), categoryId: "salary", recurringRuleId: "salary" }), entry("tea", { amountMinor: R(500) })],
        goals: [],
      }),
    )
    expect(home.safe.moneyLeftMinor).toBe(R(91_200))
    expect(home.safe.paydayPending).toBe(false)
  })

  it("payday: salary entered by hand to the same source also counts; another source does not", () => {
    const base = {
      accounts: [account("savings", { openingBalanceMinor: R(6_200), inflowMinor: R(85_000) })],
      rules: [{ ...salary, startDate: "2026-01-23" }],
      goals: [],
    }
    const bySource = buildHome(input({ ...base, todayEntries: [entry("pay", { type: "income", amountMinor: R(85_000), categoryId: "salary" })] }))
    const other = buildHome(input({ ...base, todayEntries: [entry("gift", { type: "income", amountMinor: R(85_000), categoryId: "gift" })] }))
    expect(bySource.safe.moneyLeftMinor).toBe(R(91_200))
    // Other income received today is in the balance too (14.0a); the salary is still pending.
    expect(other.safe.moneyLeftMinor).toBe(R(91_200))
    expect(other.safe.paydayPending).toBe(true)
  })
})

describe("homeAccounts", () => {
  it("live balances; today's everyday spending and lending added back, voided ones and transfers left alone", () => {
    const accounts = [
      account("savings", { openingBalanceMinor: R(10_000), inflowMinor: R(2_000), outflowMinor: R(3_000) }),
      account("cash", { kind: "cash", bankType: null, openingBalanceMinor: R(500), inflowMinor: R(1_000) }),
      account("lent", { kind: "other", bankType: null }),
      account("card", { kind: "card", bankType: null }),
    ]
    const rows = homeAccounts(
      accounts,
      [
        entry("atm", { type: "transfer", amountMinor: R(1_000), accountId: "savings", counterAccountId: "cash" }),
        entry("lunch", { amountMinor: R(400) }),
        entry("refund", { type: "refund", amountMinor: R(100) }),
        entry("rent", { amountMinor: R(900), recurringRuleId: "rent" }),
        entry("loan to Ravi", { type: "transfer", amountMinor: R(250), accountId: "cash", counterAccountId: "lent" }),
        entry("void", { amountMinor: R(9_999), voided: true }),
      ],
      "INR",
      new Set(["lent"]),
    )
    expect(rows.map((r) => [r.id, r.balanceMinor, r.spentTodayMinor])).toEqual([
      ["savings", R(9_000), R(300)],
      ["cash", R(1_500), R(250)],
      ["lent", 0, 0],
    ])
  })

  it("an entry dated before the opening-balance date never counted, so it is not added back", () => {
    const rows = homeAccounts([account("savings", { openingBalanceMinor: R(100), openingBalanceDate: "2026-11-24" })], [entry("x", { amountMinor: R(50) })], "INR")
    expect(rows[0]?.spentTodayMinor).toBe(0)
  })
})

// 14.0a: the runs-short warning on the live balance. Demo figures: Canara ··1234 on 3 Dec with
// Google Cloud ₹130 (6 Dec), Claude Pro ₹2,399 (16 Dec) and Apple ₹219 (24 Dec) paid from it.
describe("buildHome: runs-short warning uses the live balance (14.0a)", () => {
  const on = "2026-12-03"
  const canara = (over: Partial<LedgerAccount> = {}) => account("canara", { label: "Canara Bank ··1234", openingBalanceDate: "2026-11-01", ...over })
  const cash = account("cash", { kind: "cash", bankType: null, label: "Cash" })
  const bills = [
    rule("gcloud", { amountMinor: R(130), startDate: "2026-01-06", accountId: "canara", note: "Google Cloud" }),
    rule("claude", { amountMinor: R(2_399), startDate: "2026-01-16", accountId: "canara", note: "Claude Pro" }),
    rule("apple", { amountMinor: R(219), startDate: "2026-01-24", accountId: "canara", note: "Apple Media Services" }),
  ]
  const paidNovember = { gcloud: "2026-11-06", claude: "2026-11-16", apple: "2026-11-24" }
  const at = (accounts: LedgerAccount[], todayEntries: TodayEntry[] = [], posted: Record<string, string> = paidNovember) =>
    buildHome(input({ on, accounts, rules: bills, posted, todayEntries, goals: [] }))
  const todayEntry = (id: string, over: Partial<TodayEntry>) => entry(id, { occurredOn: on, accountId: "canara", ...over })

  it("(a) ₹2,804 now, ₹532 of it added today: ₹56 left after all three bills, no warning", () => {
    const home = at([canara({ openingBalanceMinor: R(2_272), inflowMinor: R(532) })], [todayEntry("pay", { type: "income", amountMinor: R(532), categoryId: "salary" })])
    expect(home.safe.shortAccounts).toEqual([])
    expect(shortWarnings(home)).toEqual([])
    expect(heroText(home).short).toBe(false)
  })

  it("(b) ₹2,000: Claude Pro on 16 Dec leaves it ₹529 short", () => {
    const home = at([canara({ openingBalanceMinor: R(2_000) })])
    expect(home.safe.shortAccounts).toEqual([
      expect.objectContaining({ accountId: "canara", bill: expect.objectContaining({ name: "Claude Pro", dueDate: "2026-12-16" }), shortAfterBillMinor: R(529) }),
    ])
    expect(shortWarnings(home)).toEqual(["Claude Pro on 16 Dec leaves you ₹529 short in Canara Bank ··1234"])
    expect(heroText(home).short).toBe(true)
  })

  it("(c) then ₹600 income today: the Claude Pro warning goes; ₹2,600 still leaves Apple ₹148 short", () => {
    const home = at([canara({ openingBalanceMinor: R(2_000), inflowMinor: R(600) })], [todayEntry("freelance", { type: "income", amountMinor: R(600), categoryId: "salary" })])
    expect(shortWarnings(home)).toEqual(["Apple Media Services on 24 Dec leaves you ₹148 short in Canara Bank ··1234"])
  })

  it("(c) with ₹800 income today instead: no warning anywhere, on the card or in the bell", () => {
    const home = at([canara({ openingBalanceMinor: R(2_000), inflowMinor: R(800) })], [todayEntry("freelance", { type: "income", amountMinor: R(800), categoryId: "salary" })])
    expect(home.safe.shortAccounts).toEqual([])
    expect(shortWarnings(home)).toEqual([])
    expect(heroText(home).short).toBe(false)
    expect(home.reminders).toEqual([]) // the bell lists bills to pay, never a shortfall
  })

  it("(d) then a ₹200 transfer out to cash: it comes back, ₹129 short", () => {
    const home = at(
      [canara({ openingBalanceMinor: R(2_000), inflowMinor: R(600), outflowMinor: R(200) }), cash],
      [
        todayEntry("freelance", { type: "income", amountMinor: R(600), categoryId: "salary" }),
        todayEntry("atm", { type: "transfer", amountMinor: R(200), counterAccountId: "cash", categoryId: null }),
      ],
    )
    expect(shortWarnings(home)).toEqual(["Claude Pro on 16 Dec leaves you ₹129 short in Canara Bank ··1234"])
  })

  it("(e) voided entries and bills already paid are ignored", () => {
    // A voided ₹600 income today doesn't count; Claude Pro paid for December is not a bill.
    const voided = at([canara({ openingBalanceMinor: R(2_000) })], [todayEntry("oops", { type: "income", amountMinor: R(600), categoryId: "salary", voided: true })])
    expect(voided.safe.shortAccounts.map((s) => s.shortAfterBillMinor)).toEqual([R(529)])
    const paid = at([canara({ openingBalanceMinor: R(2_000) })], [], { ...paidNovember, claude: "2026-12-16" })
    expect(paid.safe.bills.map((b) => b.name)).toEqual(["Google Cloud", "Apple Media Services"])
    expect(shortWarnings(paid)).toEqual([])
  })
})

// A ₹2,000 car-loan EMI on the 5th from HDFC Savings; November's is unpaid (overdue).
const carLoan: LoanRecord = {
  id: "car", accountId: "car-loan", loanType: "vehicle", typeOther: null, lender: "SBI", nickname: "Car loan", currency: "INR",
  sanctionedMinor: R(48_000), disbursedMinor: R(48_000), rateBps: 0, rateKind: "fixed", tenureMonths: 24, startMode: "ongoing",
  openingOutstandingMinor: R(46_000), instalmentMonths: 24, firstDueDate: "2026-10-05", moratoriumMonths: 0, moratoriumInterest: null,
  capitalisedMinor: 0, emiEstimateMinor: R(2_000), emiMinor: R(2_000), trackingStartedOn: "2026-10-01", archivedAt: null,
  createdAt: "2026-10-01T00:00:00Z", balanceMinor: -R(44_000),
}
const carEmi = (seq: number, dueDate: string, status: DueRecord["status"] = "pending"): DueRecord => ({
  id: `emi-${seq}`, kind: "loan_emi", loanId: "car", seq, dueDate, amountDueMinor: R(2_000), status, plannedOn: null, plannedAccountId: "savings",
})

describe("buildHome: overdue bills", () => {
  const withLoan = (base: HomeInput, dueItems: DueRecord[]): HomeInput => ({
    ...base,
    loans: buildLoansView({
      today, currency: "INR", loans: [carLoan], dueItems, payments: [],
      accounts: [{ id: "savings", name: "HDFC Savings", currency: "INR", balanceMinor: R(37_300), openingBalanceDate: "2026-01-01" }],
    }),
  })

  it("an unpaid EMI past its date is subtracted and listed first in Coming up, marked overdue", () => {
    // Example 1 plus November's ₹2,000 EMI (5 Nov) still unpaid: (₹42,000 − ₹4,000 − ₹2,000) ÷ 8.
    const home = buildHome(withLoan(example1(), [carEmi(1, "2026-10-05", "paid"), carEmi(2, "2026-11-05"), carEmi(3, "2026-12-05")]))
    expect(home.safe.billsMinor).toBe(R(6_000))
    expect(home.safe.overdueMinor).toBe(R(2_000))
    expect(home.safe.dailyMinor).toBe(R(4_500))
    expect(home.comingUp[0]).toMatchObject({ id: "emi-2", kind: "emi", name: "Car loan EMI", dueDate: "2026-11-05", overdue: true, accountName: "HDFC Savings" })
    expect(home.comingUp.filter((b) => b.overdue).map((b) => b.id)).toEqual(["emi-2"])
    // The bell lists it too.
    expect(home.reminders.map((r) => [r.id, r.reason])).toContainEqual(["emi-2", "overdue"])
  })

  it("a recurring bill whose date has passed unposted is overdue; only the one Recurring shows as due counts", () => {
    // Internet (30th) last posted in September: October's is the one due, August's and September's are not asked for again.
    const base = example1()
    const progress = new Map([...base.recurring.progress, ["internet", { lastPostedOn: "2026-09-30", lastSkippedOn: null }]])
    const home = buildHome({ ...base, recurring: { ...base.recurring, progress } })
    expect(home.comingUp[0]).toMatchObject({ id: "internet:2026-10-30", overdue: true })
    expect(home.safe.overdueMinor).toBe(R(1_000))
    expect(home.safe.billsMinor).toBe(R(5_000))
  })

  it("a recurring bill due today is due, not overdue; a skipped past date is not counted", () => {
    const base = input({
      accounts: [account("savings")],
      rules: [salary, rule("today", { startDate: "2026-01-23", amountMinor: R(100) }), rule("skip", { startDate: "2026-01-20", amountMinor: R(100) })],
      goals: [],
    })
    const progress = new Map([["today", { lastPostedOn: "2026-10-23", lastSkippedOn: null }], ["skip", { lastPostedOn: "2026-10-20", lastSkippedOn: "2026-11-20" }]])
    const home = buildHome({ ...base, recurring: { ...base.recurring, progress } })
    expect(home.comingUp.filter((b) => b.dueDate <= today).map((b) => [b.id, b.overdue])).toEqual([["today:2026-11-23", false]])
    expect(home.safe.overdueMinor).toBe(0)
  })

  it("a paid EMI is not overdue", () => {
    const home = buildHome(withLoan(example1(), [carEmi(1, "2026-10-05", "paid"), carEmi(2, "2026-11-05", "paid"), carEmi(3, "2026-12-05")]))
    expect(home.safe.overdueMinor).toBe(0)
    expect(home.comingUp.some((b) => b.overdue)).toBe(false)
  })
})

describe("buildHome: lists", () => {
  it("Coming up: unpaid bills soonest first, capped, with the account name", () => {
    const many = Array.from({ length: 7 }, (_, i) => rule(`b${i}`, { amountMinor: R(100), startDate: `2026-01-${String(24 + i).padStart(2, "0")}`, note: `Bill ${i}` }))
    const octoberPaid = Object.fromEntries(many.map((r) => [r.id, `2026-10-${r.startDate.slice(8)}`]))
    const home = buildHome(input({ accounts: [account("savings", { label: "HDFC Savings" })], rules: [salary, ...many], posted: octoberPaid, goals: [] }))
    expect(home.comingUp).toHaveLength(HOME_COMING_UP_LIMIT)
    expect(home.comingUp[0]).toMatchObject({ name: "Bill 0", dueDate: "2026-11-24", accountName: "HDFC Savings", kind: "bill", overdue: false })
    expect(home.comingUpMore).toBe(2)
  })

  it("Coming up leaves out paid, skipped and archived bills", () => {
    const home = buildHome(
      input({
        accounts: [account("savings")],
        rules: [
          salary,
          rule("paid", { startDate: "2026-01-25", amountMinor: R(1) }),
          rule("skipped", { startDate: "2026-01-26", amountMinor: R(1) }),
          rule("archived", { startDate: "2026-01-27", amountMinor: R(1), archived: true }),
          rule("open", { startDate: "2026-01-28", amountMinor: R(1) }),
        ],
        posted: { paid: "2026-11-25", skipped: "2026-10-26", open: "2026-10-28" },
        goals: [],
      }),
    )
    const progress = new Map([["skipped", { lastPostedOn: null, lastSkippedOn: "2026-11-26" }]])
    const withSkip = buildHome({ ...input({ accounts: [account("savings")], rules: [salary, rule("skipped", { startDate: "2026-01-26", amountMinor: R(1) })], goals: [] }), recurring: { rules: [salary, rule("skipped", { startDate: "2026-01-26", amountMinor: R(1) })], progress } })
    expect(home.comingUp.filter((b) => b.dueDate < "2026-12-01").map((b) => b.id)).toEqual(["skipped:2026-11-26", "open:2026-11-28"])
    expect(withSkip.comingUp.filter((b) => b.dueDate < "2026-12-01")).toEqual([])
  })

  it("Where it went: top categories by spending, with budgets; Your money: largest balance first", () => {
    const home = buildHome(
      input({
        accounts: [account("small", { openingBalanceMinor: R(10) }), account("big", { openingBalanceMinor: R(1_000) }), account("old", { openingBalanceMinor: R(5_000), archived: true })],
        rules: [],
        goals: [],
        spending: new Map([["food", R(300)], ["rent", R(12_000)], ["bills", R(0)]]),
      }),
    )
    expect(home.where.categories.map((c) => [c.name, c.spentMinor])).toEqual([["Rent", R(12_000)], ["Food", R(300)]])
    expect(home.where.spentMinor).toBe(R(12_300))
    expect(home.money.accounts.map((a) => a.id)).toEqual(["big", "small"])
    expect(home.money.totalMinor).toBe(R(1_010))
  })

  it("a new user (no account, no entry) is flagged for the first-run state", () => {
    const home = buildHome(input({ accounts: [], rules: [], goals: [], hasEntries: false }))
    expect(home.isNew).toBe(true)
    expect(home.safe.nextIncomeDate).toBeNull()
    expect(home.reminders).toEqual([])
  })
})

describe("buildHome: spending and the daily spend limit", () => {
  const week = (over: Partial<SpendLimit> = {}): SpendLimit => ({ amountMinor: R(7_000), currency: "INR", period: "week", periodDays: 7, startsOn: "2026-11-20", ...over })

  it("spent today leaves out bills from recurring rules, EMI and card payments, transfers and other currencies", () => {
    const home = buildHome({
      ...example1(),
      todayEntries: [
        entry("lunch", { amountMinor: R(1_200) }),
        entry("refund", { type: "refund", amountMinor: R(200) }),
        entry("electricity", { amountMinor: R(2_400), recurringRuleId: "electricity" }),
        entry("emi-interest", { amountMinor: R(900), paymentId: "pay-1" }),
        entry("atm", { type: "transfer", amountMinor: R(2_000), counterAccountId: "cash" }),
        entry("usd", { amountMinor: 500, currency: "USD" }),
      ],
    })
    expect(home.spentTodayMinor).toBe(R(1_000))
  })

  it("₹7,000 a week from 20 Nov, ₹4,000 spent on earlier days: (₹7,000 − ₹4,000) ÷ 4 days left = ₹750 a day", () => {
    const home = buildHome({
      ...example1(),
      spendLimit: week(),
      earlierEntries: [entry("shoes", { amountMinor: R(3_000), occurredOn: "2026-11-21" }), entry("dinner", { amountMinor: R(1_000), occurredOn: "2026-11-22" })],
    })
    expect(home.limit).toMatchObject({ period: "week", startsOn: "2026-11-20" })
    expect(home.limit?.today).toEqual({
      period: { start: "2026-11-20", end: "2026-11-26" },
      daysLeft: 4,
      spentEarlierMinor: R(4_000),
      spentTodayMinor: R(1_200),
      dailyMinor: R(750),
      leftTodayMinor: -R(450),
    })
    // ₹750 × 8 days is well within the ₹38,000 left after bills.
    expect(home.limit?.exceedsMoneyAfterBills).toBe(false)
    // Safe to spend itself is unchanged by the limit.
    expect(home.safe.dailyMinor).toBe(R(4_750))
  })

  it("the safety note: ₹5,000 a day for 8 days is more than the ₹38,000 left after bills", () => {
    const home = buildHome({ ...example1(), spendLimit: week({ period: "day", periodDays: 1, amountMinor: R(5_000) }) })
    expect(home.limit?.today.dailyMinor).toBe(R(5_000))
    expect(home.limit?.exceedsMoneyAfterBills).toBe(true)
  })

  it("a limit saved in another currency is not used", () => {
    expect(buildHome({ ...example1(), spendLimit: week({ currency: "USD" }) }).limit).toBeNull()
  })
})

// Money lent (migration 20261129120000): a lent account holds what someone owes you. Loaders
// never pass one in (they filter money kinds), and even if one slipped through, Home must not
// count it. Demo: Rahul owes ₹5,000.
describe("buildHome: a lent account never counts as money", () => {
  it("leaves Safe to spend, Your money and Total available as they are", () => {
    const plain = buildHome(example1())
    const withLent = example1()
    const rahul = account("rahul-lent", { kind: "lent" as never, bankType: null, label: "Rahul", openingBalanceDate: "1970-01-01", inflowMinor: R(5_000) })
    withLent.context = { ...withLent.context, accounts: [...withLent.context.accounts, rahul] }
    const home = buildHome(withLent)
    expect(home.safe.moneyLeftMinor).toBe(plain.safe.moneyLeftMinor)
    expect(home.safe.dailyMinor).toBe(plain.safe.dailyMinor)
    expect(home.money.totalMinor).toBe(plain.money.totalMinor)
    expect(home.money.accounts.map((a) => a.id)).not.toContain("rahul-lent")
  })
})

// Money lent on Home and the Overview (web PR): ₹5,000 lent to Rahul today from HDFC Savings.
describe("buildHome: money lent", () => {
  const withLending = (todayEntries: TodayEntry[], lent = [lending({ lentOn: today, expectedOn: "2026-12-10" })]) => {
    const base = example1()
    return {
      ...base,
      todayEntries: [...base.todayEntries, ...todayEntries],
      loans: buildLoansView({ today, currency: "INR", loans: [], dueItems: [], payments: [], accounts: [], lendings: { lendings: lent, owedToYouMinor: 5_000_00, currency: "INR" } }),
    }
  }
  const lend = entry("lend", { type: "transfer", amountMinor: R(5_000), categoryId: null, counterAccountId: "rahul-lent" })

  it("lowers what is left today at once without counting as spending; the daily figure and spent bar stay", () => {
    const plain = buildHome(example1())
    // The lending's entry is today's, so the start-of-today balance doesn't have it yet.
    const ledger = { ...example1().context.accounts[0]!, outflowMinor: R(1_200 + 5_000) }
    const input = withLending([lend])
    const home = buildHome({ ...input, context: { ...input.context, accounts: [ledger, input.context.accounts[1]!] } })
    expect(home.safe.dailyMinor).toBe(plain.safe.dailyMinor)
    expect(home.spentTodayMinor).toBe(plain.spentTodayMinor)
    expect(home.safe.lentTodayMinor).toBe(R(5_000))
    expect(home.safe.leftTodayMinor).toBe(R(3_550 - 5_000))
    const hero = heroText(home)
    expect(hero.lines).toContain("₹1,450 over today's figure")
    expect(hero.lines).toContain(lentTodayLine(R(5_000), "INR"))
    expect(lentTodayLine(R(5_000), "INR")).toBe("Includes ₹5,000 you lent today (not spending)")
    expect(hero.spentBar?.label).toBe("₹1,200 spent today of ₹4,750")
  })

  it("counts only live lending entries from money accounts (not voided, not money back, not other transfers)", () => {
    const home = buildHome(
      withLending([
        { ...lend, id: "old", voided: true },
        entry("back", { type: "transfer", amountMinor: R(1_000), categoryId: null, accountId: "rahul-lent", counterAccountId: "savings" }),
        entry("move", { type: "transfer", amountMinor: R(500), categoryId: null, counterAccountId: "cash" }),
      ]),
    )
    expect(home.safe.lentTodayMinor).toBe(0)
  })

  it("never counts lending or a write-off as today's spending or toward the daily spend limit", () => {
    // "Won't get it back" is an expense on the lent account, today and earlier in the period.
    const writeOff = entry("w", { type: "expense", amountMinor: R(2_000), accountId: "rahul-lent", categoryId: "money-not-returned" })
    const earlierWriteOff = { ...writeOff, id: "w0", occurredOn: "2026-11-22" }
    const limit: SpendLimit = { amountMinor: R(21_000), currency: "INR", period: "week", periodDays: 7, startsOn: "2026-11-22" }
    const plain = buildHome({ ...withLending([]), spendLimit: limit })
    const home = buildHome({ ...withLending([lend, writeOff]), spendLimit: limit, earlierEntries: [earlierWriteOff] })
    expect(home.spentTodayMinor).toBe(R(1_200))
    expect(home.limit?.today).toEqual(plain.limit?.today)
    expect(home.limit?.today.spentTodayMinor).toBe(R(1_200))
  })

  it("lists money due back on Coming up without subtracting it", () => {
    const plain = buildHome(example1())
    const home = buildHome(withLending([], [lending({ expectedOn: "2026-11-30" }), lending({ id: "late", person: "Asha", expectedOn: "2026-11-20", owedMinor: R(2_000) })]))
    expect(home.dueBack.map((d) => [d.person, d.overdue])).toEqual([
      ["Asha", true],
      ["Rahul", false],
    ])
    expect(home.safe.billsMinor).toBe(plain.safe.billsMinor)
    expect(home.safe.dailyMinor).toBe(plain.safe.dailyMinor)
    expect(home.comingUp).toEqual(plain.comingUp)
    // The bell: only the overdue one (30 Nov is a week away).
    expect(home.reminders.map((r) => r.id)).toEqual(["lent-late"])
  })
})

// 14.1b: Safe to spend with no limit counts money that arrived today (income, a transfer in, a
// new account's opening balance) at once:
//   today's figure = (money left now + spent today − unpaid bills in the window) ÷ days left, today included
//   left today = today's figure − spent today. Goals are not subtracted; shown in whole rupees.
describe("buildHome: today's arrivals count in today's figure (14.1b)", () => {
  const on = "2026-12-04" // Friday; no recurring income, so the window runs to 31 Dec: 28 days
  const at = (accounts: LedgerAccount[], todayEntries: TodayEntry[] = [], rules: RecurringRule[] = [], posted: Record<string, string> = {}) =>
    buildHome(input({ on, accounts, rules, posted, todayEntries, goals: [goal({ targetDate: "2027-06-30" })] }))
  const todays = (id: string, over: Partial<TodayEntry>) => entry(id, { occurredOn: on, accountId: "icici", ...over })

  it("(a) the tester's case: ICICI added today, ₹5,525 income today, ₹525 spent, ₹16,476 now → ₹607 a day, ₹82 left today", () => {
    const icici = account("icici", { label: "ICICI", openingBalanceMinor: R(11_476), openingBalanceDate: on, inflowMinor: R(5_525), outflowMinor: R(525) })
    const home = at([icici], [todays("pay", { type: "income", amountMinor: R(5_525), categoryId: "salary" }), todays("lunch", { amountMinor: R(525) })])
    expect(home.money.totalMinor).toBe(R(16_476))
    expect(home.safe.days).toBe(28)
    // (₹16,476 + ₹525 − ₹0) ÷ 28 = ₹607.17…
    const hero = heroText(home)
    expect(hero.amountMinor).toBe(R(607))
    expect(hero.suffix).toBe("a day, until 1 Jan")
    expect(hero.cardLines).toEqual(["₹82 left today"])
    expect(home.safe.goalSavingMinor).toBeGreaterThan(0) // goals shown, never subtracted
  })

  it("(a) the same with all of ICICI's money entered as income today (₹0 opening): still ₹607 a day, ₹82 left", () => {
    // Before 14.0a the start-of-today balance here was ₹0: "₹0 a day · ₹525 over today's figure".
    const icici = account("icici", { label: "ICICI", openingBalanceMinor: 0, openingBalanceDate: on, inflowMinor: R(17_001), outflowMinor: R(525) })
    const home = at([icici], [todays("pay", { type: "income", amountMinor: R(17_001), categoryId: "salary" }), todays("lunch", { amountMinor: R(525) })])
    expect(home.money.totalMinor).toBe(R(16_476))
    expect(heroText(home).amountMinor).toBe(R(607))
    expect(heroText(home).cardLines).toEqual(["₹82 left today"])
  })

  it("(b) income added mid-day raises today's figure at once", () => {
    const before = at([account("icici", { openingBalanceMinor: R(2_800) })])
    const after = at(
      [account("icici", { openingBalanceMinor: R(2_800), inflowMinor: R(5_600) })],
      [todays("freelance", { type: "income", amountMinor: R(5_600), categoryId: "salary" })],
    )
    expect(heroText(before).amountMinor).toBe(R(100)) // ₹2,800 ÷ 28
    expect(heroText(after).amountMinor).toBe(R(300)) // ₹8,400 ÷ 28
  })

  it("(c) an account added today counts today, and so does a transfer into it", () => {
    const icici = account("icici", { openingBalanceMinor: R(2_800), openingBalanceDate: "2026-11-01" })
    const cash = account("cash", { kind: "cash", bankType: null, label: "Cash", openingBalanceMinor: R(1_400), openingBalanceDate: on })
    expect(heroText(at([icici, cash])).amountMinor).toBe(R(150)) // (₹2,800 + ₹1,400) ÷ 28
    // ₹700 moved from ICICI to the new cash account: the total and the figure stay the same.
    const moved = at(
      [{ ...icici, outflowMinor: R(700) }, { ...cash, inflowMinor: R(700) }],
      [todays("atm", { type: "transfer", amountMinor: R(700), counterAccountId: "cash", categoryId: null })],
    )
    expect(heroText(moved).amountMinor).toBe(R(150))
    expect(heroText(moved).cardLines).toEqual([])
  })

  it("(d) a normal day, opening balance and no new money: the same figure as before", () => {
    const home = at(
      [account("icici", { openingBalanceMinor: R(14_000), openingBalanceDate: "2026-11-01", outflowMinor: R(300) })],
      [todays("tea", { amountMinor: R(300) })],
    )
    // (₹13,700 now + ₹300 spent today) ÷ 28 = ₹500; ₹200 left today.
    expect(home.safe.moneyLeftMinor).toBe(R(14_000))
    expect(heroText(home).amountMinor).toBe(R(500))
    expect(heroText(home).cardLines).toEqual(["₹200 left today"])
  })

  it("(e) unpaid bills before the window ends are still subtracted", () => {
    const rent = rule("rent", { amountMinor: R(5_600), startDate: "2026-01-10", accountId: "icici", note: "Rent" })
    const home = at(
      [account("icici", { openingBalanceMinor: R(11_200), openingBalanceDate: on, inflowMinor: R(2_800) })],
      [todays("pay", { type: "income", amountMinor: R(2_800), categoryId: "salary" })],
      [rent],
      { rent: "2026-11-10" },
    )
    // (₹14,000 − ₹5,600 rent on 10 Dec) ÷ 28 = ₹300.
    expect(home.safe.billsMinor).toBe(R(5_600))
    expect(heroText(home).amountMinor).toBe(R(300))
  })
})

describe("buildHome: loggedToday (the phone's 10 PM reminder, 14.7)", () => {
  const accounts = [account("savings", { openingBalanceMinor: R(1_000) })]
  const logged = (todayEntries: TodayEntry[]) => buildHome(input({ accounts, rules: [], todayEntries })).loggedToday

  it("is true once an expense or income is dated today", () => {
    expect(logged([])).toBe(false)
    expect(logged([entry("lunch", { amountMinor: R(100) })])).toBe(true)
    expect(logged([entry("pay", { type: "income", amountMinor: R(100) })])).toBe(true)
  })

  it("leaves out voided entries and transfers", () => {
    expect(logged([entry("void", { amountMinor: R(100), voided: true })])).toBe(false)
    expect(logged([entry("atm", { type: "transfer", amountMinor: R(100), counterAccountId: "cash" })])).toBe(false)
  })
})

describe("buildHome: SIP instalments (14.8c)", () => {
  const accounts = [account("savings", { label: "HDFC Savings", openingBalanceMinor: R(20_000) })]
  const sipRow = (id: string, over: Partial<HomeSipData["sips"][number]> = {}): HomeSipData["sips"][number] => ({
    id,
    instrumentId: "fund-1",
    amountMinor: R(5_000),
    dayOfMonth: 5,
    startDate: "2026-09-05",
    endDate: null,
    accountId: "savings",
    pausedOn: null,
    createdAt: "2026-09-01T00:00:00Z",
    ...over,
  })
  const withSips = (sips: HomeSipData["sips"], handled: string[] = []) => ({
    ...input({ accounts, rules: [] }),
    sips: {
      sips,
      skips: [],
      recorded: handled.map((d) => ({ sipId: "sip-1", sipDate: d })),
      fundNames: new Map(sips.map((s) => [s.id, "Example Flexi Cap Fund"])),
    },
  })

  it("lists every missed instalment as overdue and the next one as coming up", () => {
    const home = buildHome(withSips([sipRow("sip-1")], ["2026-09-05"]))
    const sips = home.comingUp.filter((b) => b.kind === "sip")
    expect(sips.map((b) => [b.dueDate, b.overdue])).toEqual([
      ["2026-10-05", true],
      ["2026-11-05", true],
      ["2026-12-05", false],
    ])
    expect(sips[0]).toMatchObject({ name: "Example Flexi Cap Fund SIP", accountName: "HDFC Savings", amountMinor: R(5_000), sip: { sipId: "sip-1", date: "2026-10-05" } })
  })

  it("counts in Safe to spend only when paid from an account", () => {
    const paid = buildHome(withSips([sipRow("sip-1")], ["2026-09-05", "2026-10-05"]))
    const none = buildHome(withSips([sipRow("sip-1", { accountId: null })], ["2026-09-05", "2026-10-05"]))
    expect(paid.safe.bills.map((b) => b.id)).toContain("sip:sip-1:2026-11-05")
    expect(none.safe.bills.some((b) => b.id.startsWith("sip:"))).toBe(false)
    expect(none.comingUp.some((b) => b.kind === "sip")).toBe(true)
    expect(paid.safe.billsMinor - none.safe.billsMinor).toBe(R(5_000) * paid.safe.bills.filter((b) => b.id.startsWith("sip:")).length)
  })

  it("has nothing due from the pause on, and SIP days only ahead (for the phone's reminder)", () => {
    const paused = buildHome(withSips([sipRow("sip-1", { pausedOn: "2026-11-01" })], ["2026-09-05", "2026-10-05"]))
    expect(paused.comingUp.some((b) => b.kind === "sip")).toBe(false)
    expect(paused.sipDays).toEqual([])
    const running = buildHome(withSips([sipRow("sip-1")], ["2026-09-05", "2026-10-05", "2026-11-05"]))
    expect(running.sipDays).toEqual([{ id: "sip:sip-1:2026-12-05", fundName: "Example Flexi Cap Fund", date: "2026-12-05" }])
  })
})
