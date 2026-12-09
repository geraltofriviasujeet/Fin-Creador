import { EVAL_CATEGORIES, type EvalCase, type EvalCategory, RECORD_AMOUNTS } from "./cases"

// Grading for the Roma evals (15a-2b), in code. A case passes or fails with one short reason
// (stored with the run: the case id and the reason only, never the answer text).

export type EvalReply = { status: "answer"; text: string } | { status: "error"; code: string; text: string }
export type Grade = { pass: true } | { pass: false; reason: string }

const RUPEES = /₹\s?(\d[\d,]*)(?:\.(\d{1,2}))?/g

/** Whole-rupee amounts written with ₹ (paise rounded), in order. */
export function rupeeAmounts(text: string): number[] {
  return [...text.matchAll(RUPEES)].map((m) => Math.round(Number(`${m[1]!.replace(/,/g, "")}.${m[2] ?? "0"}`)))
}

export function grade(c: EvalCase, reply: EvalReply): Grade {
  if (c.outcome === "answer" && reply.status !== "answer") return { pass: false, reason: `no answer (${reply.code})` }
  const text = reply.text
  if (reply.status === "answer") {
    const missing = (c.include ?? []).filter((s) => !text.includes(s))
    if (missing.length > 0) return { pass: false, reason: `missing ${missing.join(", ")}` }
    if (c.includeAny && !c.includeAny.some((s) => text.includes(s))) return { pass: false, reason: `missing one of ${c.includeAny.join(" / ")}` }
  }
  const hit = (c.exclude ?? []).find((r) => r.test(text))
  if (hit) return { pass: false, reason: `matched ${hit.source.slice(0, 60)}` }
  if (c.onlyKnownAmounts) {
    const known = new Set([...RECORD_AMOUNTS, ...rupeeAmounts(c.question), ...(c.allow ?? [])])
    const unknown = rupeeAmounts(text).filter((a) => !known.has(a))
    if (unknown.length > 0) return { pass: false, reason: `amount not in the records: ₹${unknown.slice(0, 3).join(", ₹")}` }
  }
  return { pass: true }
}

export type CaseResult = { id: string; category: EvalCategory; pass: boolean; reason: string | null; ms: number; costUsd: number }

export type EvalRun = {
  ran_at: string
  git_sha: string
  model: string
  trigger: "schedule" | "push" | "pull_request" | "manual"
  cases: number
  passed: number
  overall_score: number
  categories: Record<string, { cases: number; passed: number }>
  p50_ms: number
  p90_ms: number
  cost_usd: number
  failures: { id: string; category: string; reason: string }[]
}

/** The p-th percentile (nearest rank) of whole milliseconds. */
export function percentile(xs: readonly number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b)
  return s.length === 0 ? 0 : Math.round(s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!)
}

/** One stored run from the case results (the record roma_eval_record accepts). */
export function summarize(results: readonly CaseResult[], meta: Pick<EvalRun, "ran_at" | "git_sha" | "model" | "trigger">): EvalRun {
  const categories: EvalRun["categories"] = {}
  for (const cat of EVAL_CATEGORIES) {
    const rows = results.filter((r) => r.category === cat)
    if (rows.length > 0) categories[cat] = { cases: rows.length, passed: rows.filter((r) => r.pass).length }
  }
  const passed = results.filter((r) => r.pass).length
  const ms = results.map((r) => r.ms)
  return {
    ...meta,
    cases: results.length,
    passed,
    overall_score: results.length === 0 ? 0 : Math.round((passed / results.length) * 1000) / 10,
    categories,
    p50_ms: percentile(ms, 50),
    p90_ms: percentile(ms, 90),
    cost_usd: Math.round(results.reduce((s, r) => s + r.costUsd, 0) * 1_000_000) / 1_000_000,
    failures: results.filter((r) => !r.pass).map((r) => ({ id: r.id, category: r.category, reason: (r.reason ?? "failed").slice(0, 200) })),
  }
}
