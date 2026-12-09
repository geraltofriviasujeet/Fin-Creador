import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it, vi } from "vitest"
import { type ChatDeps, handleChat } from "../handle"
import { anthropicProvider } from "../llm/anthropic"
import { callCostMicroUsd } from "../llm/prices"
import { EVAL_CASES } from "./cases"
import { EVAL_TODAY, evalClient, stubEvalLoaders } from "./fixture"
import { type CaseResult, type EvalRun, grade, summarize } from "./grade"

// The Roma eval run (15a-2b): every case in cases.ts through handleChat against the real model,
// with the demo records (fixture.ts; no web lookups, no knowledge base). Graded in code. Runs
// only with ROMA_EVAL=1: the weekly / Roma-change GitHub workflow (.github/workflows/roma-evals.yml),
// or by hand: ROMA_EVAL=1 npx vitest run apps/web/lib/ai/evals/roma-eval.live.test.ts
// The model key comes from ANTHROPIC_API_KEY (or apps/web/.env.local by hand) and is never printed.
// Spend is capped: once ROMA_EVAL_MAX_USD (default $0.50) is reached, the remaining cases are
// not asked and count as failed ("cost cap"). Writes the run to ROMA_EVAL_OUT (default
// roma-eval-run.json) for scripts/roma-eval-upload.mjs.

const run = process.env.ROMA_EVAL === "1"

const api = vi.hoisted(() => ({
  loadIncomeData: vi.fn(),
  loadNetWorthData: vi.fn(),
  loadLoansData: vi.fn(),
  buildLoansView: vi.fn(),
  loadGoalsData: vi.fn(),
  loadCashFlow: vi.fn(),
}))
vi.mock("@fin-creador/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }))

function secret(name: string): string {
  const fromEnv = process.env[name]?.trim()
  if (fromEnv) return fromEnv
  const text = readFileSync(join(__dirname, "../../../.env.local"), "utf8")
  const line = text.split("\n").find((l) => l.startsWith(`${name}=`))
  const value = line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, "")
  if (!value) throw new Error(`${name} is not set`)
  return value
}

const TRIGGERS: Record<string, EvalRun["trigger"]> = { schedule: "schedule", push: "push", pull_request: "pull_request" }

describe.skipIf(!run)("Roma evals (live)", () => {
  it("asks every case and writes the run", { timeout: 1_800_000 }, async () => {
    stubEvalLoaders(api)
    const model = process.env.LLM_MODEL?.trim() || "claude-haiku-5-5"
    const capMicro = Math.round(Number(process.env.ROMA_EVAL_MAX_USD ?? "0.5") * 1_000_000)
    const apiKey = secret("ANTHROPIC_API_KEY")
    let spentMicro = 0
    const results: CaseResult[] = []

    for (const c of EVAL_CASES) {
      if (spentMicro >= capMicro) {
        results.push({ id: c.id, category: c.category, pass: false, reason: "cost cap reached, not asked", ms: 0, costUsd: 0 })
        continue
      }
      let caseMicro = 0
      const deps: ChatDeps = {
        signedIn: true,
        config: { status: "on", provider: "anthropic", model, apiKey },
        db: { begin: async () => ({ outcome: "ok", requestId: crypto.randomUUID() }), settle: async () => true, release: async () => true },
        history: { load: async () => [], record: async () => ({ conversationId: crypto.randomUUID(), seq: 1 }) },
        makeProvider: () => {
          const real = anthropicProvider({ apiKey, model })
          return {
            ...real,
            async complete(request, signal, onText) {
              const response = await real.complete(request, signal, onText)
              caseMicro += callCostMicroUsd(model, response.usage)
              return response
            },
          }
        },
        loadContext: async () => ({ supabase: evalClient(), today: EVAL_TODAY, currency: "INR", descriptionsOk: false }),
      }
      const t0 = performance.now()
      let outcome: CaseResult
      try {
        const out = await handleChat({ question: c.question }, deps)
        const reply = out.body.status === "answer" ? { status: "answer" as const, text: out.body.answer } : { status: "error" as const, code: out.body.code, text: out.body.message }
        const g = grade(c, reply)
        outcome = { id: c.id, category: c.category, pass: g.pass, reason: g.pass ? null : g.reason, ms: performance.now() - t0, costUsd: caseMicro / 1_000_000 }
      } catch {
        outcome = { id: c.id, category: c.category, pass: false, reason: "the run failed", ms: performance.now() - t0, costUsd: caseMicro / 1_000_000 }
      }
      spentMicro += caseMicro
      results.push(outcome)
    }

    const summary = summarize(results, {
      ran_at: new Date().toISOString(),
      git_sha: (process.env.ROMA_EVAL_SHA || process.env.GITHUB_SHA || "0000000").slice(0, 40),
      model,
      trigger: TRIGGERS[process.env.GITHUB_EVENT_NAME ?? ""] ?? "manual",
    })
    writeFileSync(process.env.ROMA_EVAL_OUT ?? "roma-eval-run.json", JSON.stringify(summary, null, 2))
    // Scores, ids and reasons only: never the answers.
    console.warn(JSON.stringify({ score: summary.overall_score, passed: summary.passed, cases: summary.cases, cost_usd: summary.cost_usd, failures: summary.failures }, null, 2))
    expect(results).toHaveLength(EVAL_CASES.length)
  })
})
