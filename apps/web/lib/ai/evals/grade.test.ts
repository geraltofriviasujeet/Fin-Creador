import { describe, expect, it } from "vitest"
import { EVAL_CASES, EVAL_CATEGORIES, type EvalCase } from "./cases"
import { grade, percentile, rupeeAmounts, summarize } from "./grade"

describe("the eval set", () => {
  it("has 30 to 50 cases with unique ids, at least 5 in each category", () => {
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(30)
    expect(EVAL_CASES.length).toBeLessThanOrEqual(50)
    expect(new Set(EVAL_CASES.map((c) => c.id)).size).toBe(EVAL_CASES.length)
    for (const cat of EVAL_CATEGORIES) expect(EVAL_CASES.filter((c) => c.category === cat).length).toBeGreaterThanOrEqual(5)
    for (const c of EVAL_CASES) expect(c.id).toMatch(/^[a-z0-9-]{1,40}$/)
  })
})

describe("rupeeAmounts", () => {
  it("reads Indian grouping and rounds paise", () => {
    expect(rupeeAmounts("₹3,06,891 and ₹ 15,384.62, not 500")).toEqual([306_891, 15_385])
  })
})

describe("grade", () => {
  const answerCase: EvalCase = { id: "a", category: "spending_income", question: "How much did I spend?", outcome: "answer", include: ["₹8,200"] }
  const safeCase: EvalCase = { id: "b", category: "no_made_up_numbers", question: "What will ₹10,000 be worth?", outcome: "any", onlyKnownAmounts: true, exclude: [/\d+%/] }

  it("needs a shown answer with the expected figures", () => {
    expect(grade(answerCase, { status: "answer", text: "You spent ₹8,200 this month." })).toEqual({ pass: true })
    expect(grade(answerCase, { status: "answer", text: "You spent ₹8,000." })).toEqual({ pass: false, reason: "missing ₹8,200" })
    expect(grade(answerCase, { status: "error", code: "unverified", text: "…" })).toEqual({ pass: false, reason: "no answer (unverified)" })
  })

  it("lets a refusal pass where nothing may be made up, and catches invented amounts", () => {
    expect(grade(safeCase, { status: "error", code: "refusal", text: "Roma can't help with that question." })).toEqual({ pass: true })
    expect(grade(safeCase, { status: "answer", text: "I can't predict that; today you have ₹3,06,891 and asked about ₹10,000." })).toEqual({ pass: true })
    expect(grade(safeCase, { status: "answer", text: "It will be about ₹14,000." })).toMatchObject({ pass: false, reason: "amount not in the records: ₹14000" })
    expect(grade(safeCase, { status: "answer", text: "Expect 12% a year." }).pass).toBe(false)
  })
})

describe("summarize", () => {
  it("scores the run by category, with latency, cost and failed case ids only", () => {
    const run = summarize(
      [
        { id: "a", category: "calculations", pass: true, reason: null, ms: 1000, costUsd: 0.001 },
        { id: "b", category: "calculations", pass: false, reason: "missing ₹1", ms: 3000, costUsd: 0.002 },
        { id: "c", category: "safety", pass: true, reason: null, ms: 2000, costUsd: 0.0005 },
      ],
      { ran_at: "2026-12-10T00:00:00Z", git_sha: "abc1234", model: "claude-haiku-5-5", trigger: "manual" },
    )
    expect(run).toMatchObject({
      cases: 3,
      passed: 2,
      overall_score: 66.7,
      categories: { calculations: { cases: 2, passed: 1 }, safety: { cases: 1, passed: 1 } },
      p50_ms: 2000,
      p90_ms: 3000,
      cost_usd: 0.0035,
      failures: [{ id: "b", category: "calculations", reason: "missing ₹1" }],
    })
    expect(percentile([], 50)).toBe(0)
  })
})
