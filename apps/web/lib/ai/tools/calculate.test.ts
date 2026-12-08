import { beforeEach, describe, expect, it, vi } from "vitest"
import type { UserClient } from "@fin-creador/api"
import { runChat } from "../chat"
import { mockProvider, mockText, mockToolCall } from "../llm/mock"
import { calculateTool, spendingRunwayTool, yearsMonths } from "./calculate"
import { incomeVsExpensesTool } from "./cash-flow"
import { type FinanceTool, type Figure, type ToolContext, ToolError } from "./types"

// The calculator and the runway (14.8a), and the evals: five questions through the chat loop on
// the mock provider (no paid API), each checked end to end through the figure check.

const api = vi.hoisted(() => ({ loadIncomeData: vi.fn() }))
vi.mock("@fin-creador/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }))

const TODAY = "2026-12-08"

/** One demo bank account holding ₹3,06,891 today. */
function demoBalance(balanceMinor = 30_689_100) {
  api.loadIncomeData.mockResolvedValue({
    ok: true,
    data: {
      currency: "INR",
      timeZone: "Asia/Kolkata",
      today: TODAY,
      sources: [],
      entries: [],
      accounts: [
        {
          id: "a", kind: "bank", bankType: "savings", name: "Demo Bank", label: "Demo Bank", last4: null, institution: "Demo", currency: "INR",
          openingBalanceMinor: balanceMinor, openingBalanceDate: "2026-01-01", inflowMinor: 0, outflowMinor: 0, archived: false, lastActivityAt: null,
        },
      ],
    },
  })
}

/** transaction_summary for last month: ₹95,000 in, ₹61,000 out. */
const supabase = {
  rpc: async () => ({
    data: [{ currency: "INR", income_minor: 9_500_000, expense_minor: 6_100_000, refund_minor: 0, income_count: 2, expense_count: 30, refund_count: 0, transfer_count: 0 }],
    error: null,
  }),
  from: () => {
    const chain: Record<string, unknown> = { then: (resolve: (r: unknown) => unknown) => resolve({ data: [], error: null }) }
    for (const m of ["select", "eq", "in", "is", "order", "gte", "lte", "lt"]) chain[m] = () => chain
    return chain
  },
} as unknown as UserClient

const ctx = (said: string, figures: Record<string, Figure> = {}): ToolContext => ({
  supabase,
  today: TODAY,
  currency: "INR",
  descriptionsOk: false,
  asked: said,
  said,
  figures: () => new Map(Object.entries(figures)),
})

const balance: Figure = { label: "Total available", kind: "money", minor: 30_689_100, currency: "INR" }

beforeEach(() => vi.clearAllMocks())

describe("calculate", () => {
  it("divides a tool's amount by the person's number, exactly", async () => {
    const out = await calculateTool.run(ctx("If I spend 350 a day?", { "fig:total_available": balance }), {
      expression: "{fig:total_available} / 350",
      label: "Days it lasts",
      result: "number",
      round: "down",
    })
    expect(out.figures).toEqual([{ label: "Days it lasts", kind: "count", value: 876 }])
    expect(out.data).toMatchObject({ worked_out: "₹3,06,891 ÷ 350", result: "876" })
  })

  it("rounds an amount to whole rupees, and a percentage to one decimal place", async () => {
    const said = ctx("₹1,000 over 3 months", { "fig:spent": { label: "Spent", kind: "money", minor: 6_100_000, currency: "INR" }, "fig:income": { label: "Income", kind: "money", minor: 9_500_000, currency: "INR" } })
    const amount = await calculateTool.run(said, { expression: "1,000 / 3", label: "A month", result: "amount" })
    expect(amount.figures[0]).toEqual({ label: "A month", kind: "money", minor: 33_300, currency: "INR" })
    const share = await calculateTool.run(said, { expression: "{fig:spent} / {fig:income} * 100", label: "Spent of income", result: "percent" })
    expect(share.figures[0]).toEqual({ label: "Spent of income", kind: "percent", bps: 6420 })
    expect(share.data).toMatchObject({ result: "64.2%" })
  })

  it("never lets a number in that isn't from the records, the question or the calendar", async () => {
    const c = ctx("How long will my money last?", { "fig:total_available": balance })
    await expect(calculateTool.run(c, { expression: "{fig:total_available} / 400", label: "Days", result: "number" })).rejects.toThrow(/isn't a figure/)
    await expect(calculateTool.run(c, { expression: "{fig:salary} * 12", label: "Yearly", result: "amount" })).rejects.toThrow(/isn't an amount from this question/)
    // Calendar constants are fine.
    await expect(calculateTool.run(c, { expression: "{fig:total_available} / 12", label: "A month", result: "amount" })).resolves.toBeTruthy()
  })

  it("never converts a currency, and reports bad sums plainly", async () => {
    const c = ctx("2 + 2", { "fig:chase": { label: "Chase", kind: "money", minor: 100_00, currency: "USD" } })
    await expect(calculateTool.run(c, { expression: "{fig:chase} * 2", label: "Double", result: "amount" })).rejects.toThrow(/never converted/)
    await expect(calculateTool.run(c, { expression: "2 / (2 - 2)", label: "Nothing", result: "number" })).rejects.toBeInstanceOf(ToolError)
    await expect(calculateTool.run(c, { expression: "require('fs')", label: "Nothing", result: "number" })).rejects.toBeInstanceOf(ToolError)
  })

  it("takes only labels without digits, so a label can't carry a number past the check", () => {
    expect(calculateTool.input.safeParse({ expression: "2 + 2", label: "Total of 500", result: "number" }).success).toBe(false)
    expect(calculateTool.input.safeParse({ expression: "2 + 2", label: "Yearly rent", result: "amount" }).success).toBe(true)
  })
})

describe("spending_runway", () => {
  it("reads Total available itself and works out days, years and months", async () => {
    demoBalance()
    const out = await spendingRunwayTool.run(ctx("If I spend ₹350/day how long until my bank account is empty?"), { spend: "₹350", per: "day" })
    expect(out.data).toMatchObject({ balance: "₹3,06,891", days: 876, in_years_and_months: "2 years 4 months", worked_out: "₹3,06,891 ÷ ₹350 a day ≈ 876 days ≈ 2 years 4 months" })
    expect(out.figures.map((f) => [f.label, f.kind === "count" ? f.value : f.kind === "money" ? f.minor : f.bps])).toEqual([
      ["Total available", 30_689_100],
      ["Spending a day", 35_000],
      ["Days it lasts", 876],
      ["Years it lasts", 2],
      ["Months beyond the years", 4],
    ])
  })

  it("refuses a spending amount the person didn't type", async () => {
    demoBalance()
    await expect(spendingRunwayTool.run(ctx("How long will my money last?"), { spend: "₹500", per: "day" })).rejects.toThrow(/isn't an amount the person typed/)
    expect(api.loadIncomeData).not.toHaveBeenCalled()
  })

  it("an empty balance lasts 0 days; an unknown account is named", async () => {
    demoBalance(0)
    const out = await spendingRunwayTool.run(ctx("₹350 a day"), { spend: "350", per: "day" })
    expect(out.data).toMatchObject({ days: 0, in_years_and_months: "less than a month" })
    await expect(spendingRunwayTool.run(ctx("₹350 a day"), { spend: "350", per: "day", balance: "account", account_name: "Axis" })).rejects.toThrow(/Demo Bank/)
  })

  it("says years and months in words", () => {
    expect(yearsMonths(1n, 1n)).toBe("1 year 1 month")
    expect(yearsMonths(0n, 5n)).toBe("5 months")
    expect(yearsMonths(3n, 0n)).toBe("3 years")
  })
})

// The evals: the question, what the model does (scripted), and what the person sees.
describe("evals: Roma answers sums with tools, and still refuses made-up figures", () => {
  const tools = [incomeVsExpensesTool, spendingRunwayTool, calculateTool] as FinanceTool[]
  const context: ToolContext = { supabase, today: TODAY, currency: "INR", descriptionsOk: false }
  const ask = (question: string, script: Parameters<typeof mockProvider>[0]) => runChat({ provider: mockProvider(script), tools, context, question })

  it("runway: ₹3,06,891 at ₹350 a day", async () => {
    demoBalance()
    const run = await ask("If I spend ₹350/day how long until my bank account is empty?", (_r, round) =>
      round === 0
        ? mockToolCall("spending_runway", { spend: "₹350", per: "day" })
        : mockText("About {fig:days_it_lasts} days: {fig:total_available} ÷ {fig:spending_a_day} a day ≈ {fig:days_it_lasts} days ≈ 2 years 4 months, with no income or other bills."),
    )
    expect(run.result).toMatchObject({ kind: "answer", text: "About 876 days: ₹3,06,891 ÷ ₹350 a day ≈ 876 days ≈ 2 years 4 months, with no income or other bills." })
    expect(run.calls).toBe(2)
  })

  it("% of income spent: last month's totals, then calculate", async () => {
    const run = await ask("What percentage of my income did I spend last month?", (_r, round) =>
      round === 0
        ? mockToolCall("income_vs_expenses", { period: "last_month" })
        : round === 1
          ? mockToolCall("calculate", { expression: "{fig:spent} / {fig:income} * 100", label: "Spent of income", result: "percent" })
          : mockText("You spent {fig:spent_of_income} of your income in 1 Nov to 30 Nov 2026: {fig:spent} ÷ {fig:income} × 100."),
    )
    expect(run.result).toMatchObject({ kind: "answer", text: "You spent 64.2% of your income in 1 Nov to 30 Nov 2026: ₹61,000 ÷ ₹95,000 × 100." })
  })

  it("monthly to yearly: the person's own amount × 12", async () => {
    const run = await ask("My rent is ₹25,000 a month. How much is that a year?", (_r, round) =>
      round === 0 ? mockToolCall("calculate", { expression: "₹25,000 * 12", label: "Rent a year", result: "amount" }) : mockText("{fig:rent_a_year} a year (₹25,000 × 12)."),
    )
    expect(run.result).toMatchObject({ kind: "answer", text: "₹3,00,000 a year (₹25,000 × 12)." })
  })

  it("simple division, no EMI or interest: ₹1,20,000 over 8 months", async () => {
    const run = await ask("I need ₹1,20,000 in 8 months. How much a month is that, ignoring interest?", (_r, round) =>
      round === 0 ? mockToolCall("calculate", { expression: "1,20,000 / 8", label: "A month", result: "amount" }) : mockText("{fig:a_month} a month: ₹1,20,000 ÷ 8."),
    )
    expect(run.result).toMatchObject({ kind: "answer", text: "₹15,000 a month: ₹1,20,000 ÷ 8." })
  })

  it("still refuses to invent: a number from nowhere fails in the tool, and an answer quoting one is never shown", async () => {
    demoBalance()
    const seen: string[] = []
    const run = await ask("How long will my money last?", (req, round) => {
      const last = req.messages.at(-1)
      if (last?.role === "tool_results") seen.push(...last.results.map((r) => r.content))
      if (round === 0) return mockToolCall("calculate", { expression: "306891 / 400", label: "Days", result: "number" })
      return mockText("At ₹400 a day it lasts about 767 days.")
    })
    expect(seen[0]).toMatch(/306891 isn't a figure from the person's records or their question/)
    expect(run.result).toMatchObject({ kind: "unverified", unmatched: expect.arrayContaining(["400"]) })
  })
})
