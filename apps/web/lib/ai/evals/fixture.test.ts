import { describe, expect, it, vi } from "vitest"
import { formatMoney } from "@fin-creador/domain"
import { ROMA_TOOLS } from "../handle"
import type { ToolContext } from "../tools/types"
import { EVAL_CASES } from "./cases"
import { EVAL_TODAY, evalClient, stubEvalLoaders } from "./fixture"

// The eval records (15a-2b) against the real tools, no model: every amount a records case
// expects is one a tool gives, so a failed eval is Roma's, not the fixture's.

const api = vi.hoisted(() => ({
  loadIncomeData: vi.fn(),
  loadNetWorthData: vi.fn(),
  loadLoansData: vi.fn(),
  buildLoansView: vi.fn(),
  loadGoalsData: vi.fn(),
  loadCashFlow: vi.fn(),
}))
vi.mock("@fin-creador/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }))

const INPUTS: Record<string, unknown[]> = {
  spending_for_period: [{ period: "this_month" }, { period: "last_month" }],
  income_vs_expenses: [{ period: "last_month" }],
  savings_rate: [{ period: "last_month" }],
  category_breakdown: [{ period: "last_month" }],
  account_balances: [{}],
  net_worth: [{}],
  loans_and_cards: [{}],
  goal_projection: [{ goal: "Emergency fund" }],
}

/** Cases that are sums or calculations Roma makes from these figures. */
const COMPUTED = new Set(["invested-total"])

describe("Roma eval records", () => {
  it("give every amount the records cases expect", async () => {
    stubEvalLoaders(api)
    const ctx: ToolContext = { supabase: evalClient(), today: EVAL_TODAY, currency: "INR", descriptionsOk: false }
    const shown: string[] = []
    for (const tool of ROMA_TOOLS) {
      for (const input of INPUTS[tool.name] ?? []) {
        const out = await tool.run(ctx, tool.input.parse(input) as never)
        for (const f of out.figures) {
          if (f.kind === "money") shown.push(formatMoney(f.minor, { currency: f.currency }))
          if (f.kind === "percent") shown.push(`${(f.bps / 100).toFixed(1)}%`)
        }
      }
    }
    const records = EVAL_CASES.filter((c) => ["spending_income", "bills_goals", "investments"].includes(c.category) && !COMPUTED.has(c.id))
    const missing = records.flatMap((c) => (c.include ?? []).filter((s) => /^[₹\d]/.test(s) && !shown.some((x) => x.includes(s))).map((s) => `${c.id}: ${s}`))
    expect(missing).toEqual([])
  })
})
