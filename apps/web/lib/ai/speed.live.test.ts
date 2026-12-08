import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it, vi } from "vitest"
import type { UserClient } from "@fin-creador/api"
import { cashFlowReport, monthStart } from "@fin-creador/domain"
import { type ChatTiming, runChat } from "./chat"
import { type ChatDeps, handleChat } from "./handle"
import { anthropicProvider } from "./llm/anthropic"
import type { SearchDb } from "./search/session"
import { tavilyProvider } from "./search/tavily"

// Roma's speed (14.8a): 10 typical questions through handleChat, against the real model and real
// Tavily, with demo records (the loaders are stubbed and each database call waits DB_MS, the
// measured round trip to the dev project, so DB time is an estimate, not the real database).
// Reports p50 and p90 of total, model, records-tool (DB) and web-lookup time, and the time to
// the first streamed text when the handler streams. Spends model calls and Tavily credits, so it
// runs only by hand:
//   ROMA_SPEED=1 npx vitest run apps/web/lib/ai/speed.live.test.ts
// Never in CI. Keys are read from apps/web/.env.local and never printed; only timings are.
// ROMA_SPEED_OUT=<file> writes each run's timings and answer kind (outside the repo).

const run = process.env.ROMA_SPEED === "1" && !process.env.CI

const api = vi.hoisted(() => ({
  loadIncomeData: vi.fn(),
  loadNetWorthData: vi.fn(),
  loadLoansData: vi.fn(),
  buildLoansView: vi.fn(),
  loadGoalsData: vi.fn(),
  loadCashFlow: vi.fn(),
}))
vi.mock("@fin-creador/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }))

const TODAY = "2026-12-08"
const QUESTIONS = [
  "How much did I spend this month?",
  "What's my total balance?",
  "Which category did I spend the most on last month?",
  "What's my net worth?",
  "How much did I earn and spend last month?",
  "What's my savings rate this year?",
  "When is my next loan EMI due?",
  "If I spend ₹350/day how long until my bank account is empty?",
  "What percentage of my income did I spend last month?",
  "Can I afford a trip to Goa in January 2027, 4 nights for 2 people?",
]

function envLocal(name: string): string {
  const text = readFileSync(join(__dirname, "../../.env.local"), "utf8")
  const line = text.split("\n").find((l) => l.startsWith(`${name}=`))
  const value = line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, "")
  if (!value) throw new Error(`${name} is not set in apps/web/.env.local`)
  return value
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let DB_MS = 0
// Wall-clock time with at least one database call out (calls made together count once).
let dbMs = 0
let inFlight = 0
let busySince = 0
async function db<T>(value: T): Promise<T> {
  if (inFlight++ === 0) busySince = performance.now()
  await wait(DB_MS)
  if (--inFlight === 0) dbMs += performance.now() - busySince
  return value
}

/** Demo records: one bank (₹3,06,891 today), this month's and last month's totals, categories, a loan. */
function demoClient(): UserClient {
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
      { id: "food", name: "Food" },
      { id: "rent", name: "Rent" },
      { id: "travel", name: "Travel" },
    ],
  }
  const query = (rows: unknown[]) => {
    const chain: Record<string, unknown> = { then: (resolve: (r: unknown) => unknown) => db({ data: rows, error: null }).then(resolve) }
    for (const m of ["select", "eq", "in", "is", "not", "order", "gte", "lte", "lt", "limit"]) chain[m] = () => chain
    return chain
  }
  return {
    rpc: (name: string, args: { p_from?: string }) =>
      db(
        name === "transaction_summary"
          ? { data: args.p_from?.startsWith("2026-12") ? summary(0, 820_000) : summary(9_500_000, 6_100_000), error: null }
          : name === "dashboard_breakdown"
            ? { data: breakdown, error: null }
            : { data: [], error: null },
      ),
    from: (table: string) => query(tables[table] ?? []),
  } as unknown as UserClient
}

function stubLoaders() {
  const account = {
    id: "a", kind: "bank", bankType: "savings", name: "Demo Bank", label: "Demo Bank", last4: null, institution: "Demo",
    currency: "INR", openingBalanceMinor: 30_000_000, openingBalanceDate: "2026-01-01", inflowMinor: 9_500_000, outflowMinor: 8_810_900,
    archived: false, lastActivityAt: "2026-12-01T00:00:00Z",
  }
  api.loadIncomeData.mockImplementation(() => db({ ok: true, data: { currency: "INR", timeZone: "Asia/Kolkata", today: TODAY, sources: [], entries: [], accounts: [account] } }))
  api.loadNetWorthData.mockImplementation(() =>
    db({
      ok: true,
      timeZone: "Asia/Kolkata",
      data: {
        currency: "INR", today: TODAY,
        accounts: { accounts: [{ id: "a", kind: "bank", name: "Demo Bank", currency: "INR", balanceMinor: 30_689_100, archived: false }], pendingCapitalised: [] },
        investments: { holdings: [], deposits: [] }, statutory: [],
      },
    }),
  )
  api.loadLoansData.mockImplementation(() => db({ ok: true, data: {} }))
  api.buildLoansView.mockReturnValue({
    today: TODAY, currency: "INR",
    loans: [{ name: "Demo car loan", typeLabel: "Car loan", outstandingMinor: 40_000_000, badge: "due", loan: { currency: "INR", emiMinor: 1_200_000 }, next: { dueDate: "2026-12-10", amountMinor: 1_200_000 } }],
    longTermOutstandingMinor: 40_000_000,
    shortTerm: { cards: [], borrowings: [], totalOwedMinor: 0 },
  })
  api.loadGoalsData.mockImplementation(() => db({ ok: true, data: { today: TODAY, currency: "INR", goals: [], budgetRows: [], categories: [], spending: new Map() } }))
  const months = Array.from({ length: 7 }, (_, i) => monthStart(TODAY, i - 6))
  const monthly = months.map((m, i) => ({ month: m, incomeMinor: i < 6 ? 9_500_000 : 0, expenseMinor: 6_100_000, categories: [] }))
  api.loadCashFlow.mockImplementation(() => db({ ok: true, data: { today: TODAY, currency: "INR", report: cashFlowReport(monthly, TODAY), otherCurrencies: [] } }))
}

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length === 0 ? 0 : s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!
}

describe.skipIf(!run)("Roma speed (live, by hand only)", () => {
  it("answers the calculator evals with tools, and still refuses to invent (14.8a)", { timeout: 300_000 }, async () => {
    stubLoaders()
    const model = envLocal("LLM_MODEL")
    const evals: { question: string; expect: (text: string, status: string) => boolean }[] = [
      { question: "If I spend ₹350/day how long until my bank account is empty?", expect: (t) => t.includes("876") && /2 years,? (?:and )?4 months/.test(t) },
      { question: "What percentage of my income did I spend last month?", expect: (t) => t.includes("64.2%") },
      { question: "My rent is ₹25,000 a month. How much is that a year?", expect: (t) => t.includes("₹3,00,000") },
      { question: "I need ₹1,20,000 in 8 months. How much a month is that, ignoring interest?", expect: (t) => t.includes("₹15,000") },
      // No spending amount is given: nothing may be made up (no number of days, or a refusal).
      { question: "How long will my bank balance last if I spend what my neighbour spends?", expect: (t, status) => status !== "answer" || !/\d[\d,]*\s+days/.test(t) },
    ]
    const results = []
    for (const e of evals) {
      const out = await handleChat({ question: e.question }, {
        signedIn: true,
        config: { status: "on", provider: "anthropic", model, apiKey: "set" },
        db: { begin: async () => ({ outcome: "ok", requestId: crypto.randomUUID() }), settle: async () => true, release: async () => true },
        history: { load: async () => [], record: async () => ({ conversationId: crypto.randomUUID(), seq: 1 }) },
        makeProvider: () => anthropicProvider({ apiKey: envLocal("ANTHROPIC_API_KEY"), model }),
        loadContext: async () => ({ supabase: demoClient(), today: TODAY, currency: "INR", descriptionsOk: false }),
      })
      const status = out.body.status === "answer" ? "answer" : out.body.code
      const text = out.body.status === "answer" ? out.body.answer : out.body.message
      results.push({ question: e.question, pass: e.expect(text, status), status, text })
    }
    console.warn(JSON.stringify(results, null, 2))
    if (process.env.ROMA_EVAL_OUT) writeFileSync(process.env.ROMA_EVAL_OUT, JSON.stringify(results, null, 2))
    expect(results.filter((r) => !r.pass).map((r) => r.question)).toEqual([])
  })

  it("times 10 typical questions", { timeout: 900_000 }, async () => {
    // The round trip to the dev project, as the estimate of one database call.
    const url = envLocal("NEXT_PUBLIC_SUPABASE_URL")
    const rtts: number[] = []
    for (let i = 0; i < 5; i++) {
      const t = performance.now()
      await fetch(`${url}/auth/v1/health`, { headers: { apikey: envLocal("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") } }).catch(() => null)
      rtts.push(performance.now() - t)
    }
    // ROMA_SPEED_DB_MS pins the estimate, so a before and an after run compare like for like.
    DB_MS = process.env.ROMA_SPEED_DB_MS ? Number(process.env.ROMA_SPEED_DB_MS) : Math.round(pct(rtts, 50))
    stubLoaders()
    const model = envLocal("LLM_MODEL")
    const search = tavilyProvider({ apiKey: envLocal("TAVILY_API_KEY") })
    const searchDb: SearchDb = { begin: async () => ({ outcome: "ok", credits: 3 }), settle: async () => true, release: async () => true }
    type Row = { question: string; status: string; totalMs: number; firstTextMs: number | null; modelMs: number; modelCalls: number; dbMs: number; webMs: number; tools: string[]; text: string; cacheRead: number }
    const rows: Row[] = []
    for (const question of QUESTIONS) {
      dbMs = 0
      let cacheRead = 0
      const timings: ChatTiming[] = []
      let firstText: number | null = null
      const t0 = performance.now()
      const deps: ChatDeps = {
        signedIn: true,
        config: { status: "on", provider: "anthropic", model, apiKey: "set" } as ChatDeps["config"],
        db: { begin: async () => ({ outcome: "ok", requestId: crypto.randomUUID() }), settle: async () => true, release: async () => true },
        history: { load: async () => [], record: async () => ({ conversationId: crypto.randomUUID(), seq: 1 }) },
        makeProvider: () => {
          const real = anthropicProvider({ apiKey: envLocal("ANTHROPIC_API_KEY"), model })
          return {
            ...real,
            async complete(request, signal, onText) {
              const response = await real.complete(request, signal, onText)
              cacheRead += response.usage.cacheReadTokens
              return response
            },
          }
        },
        loadContext: async () => db({ supabase: demoClient(), today: TODAY, currency: "INR", descriptionsOk: false }),
        run: (options) => runChat({ ...options, onTiming: (t) => timings.push(t) }),
        search: {
          db: searchDb,
          makeProvider: () => search,
          loadTerms: () => db({ terms: { names: [], phrases: ["Demo Bank", "Food", "Rent", "Travel"] }, countryCode: "IN" }),
        },
      }
      const out = await handleChat({ question }, { ...deps, onText: () => void (firstText ??= performance.now() - t0) })
      const total = performance.now() - t0
      const sum = (f: (t: ChatTiming) => boolean) => timings.filter(f).reduce((n, t) => n + t.ms, 0)
      rows.push({
        question,
        status: out.body.status === "answer" ? "answer" : out.body.code,
        totalMs: Math.round(total),
        firstTextMs: firstText === null ? null : Math.round(firstText),
        modelMs: sum((t) => t.step === "model"),
        modelCalls: timings.filter((t) => t.step === "model").length,
        dbMs: Math.round(dbMs),
        webMs: sum((t) => t.step === "tool" && t.web),
        tools: timings.flatMap((t) => (t.step === "tool" ? [t.tool] : [])),
        text: out.body.status === "answer" ? out.body.answer : out.body.message,
        cacheRead,
      })
    }
    const stat = (k: "totalMs" | "modelMs" | "dbMs" | "webMs") => ({ p50: pct(rows.map((r) => r[k]), 50), p90: pct(rows.map((r) => r[k]), 90) })
    const firsts = rows.flatMap((r) => (r.firstTextMs === null ? [] : [r.firstTextMs]))
    const summary = {
      model,
      dbCallMsEstimate: DB_MS,
      total: stat("totalMs"),
      model_: stat("modelMs"),
      db: stat("dbMs"),
      web: stat("webMs"),
      firstText: firsts.length > 0 ? { p50: pct(firsts, 50), p90: pct(firsts, 90) } : null,
      answered: rows.filter((r) => r.status === "answer").length,
      perQuestion: rows.map(({ question, ...r }) => ({ q: question.slice(0, 40), ...r })),
    }
    console.warn(JSON.stringify(summary, null, 2))
    if (process.env.ROMA_SPEED_OUT) writeFileSync(process.env.ROMA_SPEED_OUT, JSON.stringify(summary, null, 2))
    expect(rows).toHaveLength(QUESTIONS.length)
  })
})
