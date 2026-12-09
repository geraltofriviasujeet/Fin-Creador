import { z } from "zod"

// Shapes of the admin functions' JSON results (migrations 20261210120000_admin.sql and
// 20261212120000_admin_analytics.sql). Parsed before rendering, so a changed function shows
// "couldn't load" instead of wrong numbers. A count of people is null when it is 1 to 4 (shown
// as "<5"); a percentage of people is null when its group is that small.

const count = z.number().int().nonnegative()
/** People: null is 1 to 4. */
const people = count.nullable()
const pct = z.number().min(0).max(100).nullable()
const usd = z.number().nonnegative()
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const series = z.array(z.object({ day, count }))
const peopleSeries = z.array(z.object({ day, count: people }))
const untracked = z.object({ tracked: z.literal(false) })
const range = { today: day, from: day }

export const overviewSchema = z.object({
  ...range,
  people: z.object({ total: people, new: people }),
  active: z.object({ dau: people, wau: people, mau: people, range: people }),
  daily: peopleSeries,
  platforms: z.array(z.object({ platform: z.string(), people })),
  versions: z.array(z.object({ platform: z.string(), app_version: z.string(), people })),
  events: z.object({ errors: count, roma_questions: count, feedback: count, feedback_new: count }),
})
export type AdminOverview = z.infer<typeof overviewSchema>

const step = z.object({ people, pct })
const cell = z.object({ ready: z.boolean(), pct })

export const usersSchema = z.object({
  ...range,
  signups: z.object({
    total: people,
    daily: z.array(z.object({ day, total: people, email: people, google: people, apple: people, other: people })),
    methods: z.array(z.object({ method: z.string(), people })),
    platforms: z.array(z.object({ platform: z.string(), people })),
  }),
  funnel: z.object({
    signed_up: people,
    tour: untracked,
    account: step,
    expense_24h: step,
    active_day7: step.extend({ base: people }),
  }),
  cohorts: z.array(z.object({ week: day, size: people, d1: cell, d7: cell, d30: cell })),
  active: z.object({ dau: people, wau: people, mau: people, stickiness: pct, daily: peopleSeries }),
  deletions: untracked,
  inactive_14d: people,
})
export type AdminUsers = z.infer<typeof usersSchema>

export const engagementSchema = z.object({
  ...range,
  active: people,
  features: z.array(
    z.union([
      z.object({ feature: z.string(), tracked: z.literal(true), people, pct }),
      z.object({ feature: z.string(), tracked: z.literal(false) }),
    ])
  ),
  entries: z.array(z.object({ day, expense: count, income: count, transfer: count })),
})
export type AdminEngagement = z.infer<typeof engagementSchema>

export const feedbackSummarySchema = z.object({
  ...range,
  messages: count,
  senders: people,
  avg_rating: z.number().min(1).max(5).nullable(),
  kinds: z.array(z.object({ kind: z.string(), count })),
  statuses: z.array(z.object({ status: z.string(), count })),
  daily: series,
})
export type AdminFeedbackSummary = z.infer<typeof feedbackSummarySchema>

export const romaQualitySchema = z.object({
  ...range,
  ratings: z.object({ up: count, down: count, raters: people }),
  ratings_daily: z.array(z.object({ day, up: count, down: count })),
  reasons: z.array(z.object({ reason: z.string(), count })),
  questions: z.object({ asked: count, answered_or_failed_after_call: count, stopped_before_call: count, people }),
  daily: series,
  latency: z.object({ answers: count, p50_ms: count.nullable(), p90_ms: count.nullable() }),
  cost: z.object({ answers: count, total_usd: usd, avg_usd: usd.nullable(), p50_usd: usd.nullable() }),
  spend: z.object({ month_usd: usd, roma_usd: usd, cap_usd: usd.nullable() }),
  held_back: untracked,
  refusals: untracked,
})
export type AdminRomaQuality = z.infer<typeof romaQualitySchema>

const evalCategories = z.record(z.string(), z.object({ cases: count, passed: count }))
const evalRun = z.object({
  ran_at: z.string(),
  git_sha: z.string().regex(/^[0-9a-f]{7,40}$/),
  model: z.string(),
  trigger: z.string(),
  cases: count,
  passed: count,
  overall_score: z.number().min(0).max(100),
  categories: evalCategories,
  p50_ms: count,
  p90_ms: count,
  cost_usd: usd,
})

export const romaEvalsSchema = z.object({
  runs: z.array(evalRun),
  latest: evalRun.extend({ failures: z.array(z.object({ id: z.string(), category: z.string(), reason: z.string() })) }).nullable(),
})
export type AdminRomaEvals = z.infer<typeof romaEvalsSchema>

export const errorsSchema = z.object({
  ...range,
  total: count,
  people,
  platforms: z.array(z.object({ platform: z.string(), count })),
  groups: z.array(z.object({ error_code: z.string(), screen: z.string(), platform: z.string(), app_version: z.string(), count })),
  daily: series,
})
export type AdminErrors = z.infer<typeof errorsSchema>

export const FEEDBACK_KINDS = ["bug", "idea", "praise", "other"] as const
export const FEEDBACK_STATUSES = ["new", "seen", "done"] as const
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number]

/** Share of 👍 among ratings, as a whole percent; null with no ratings. */
export function happyPercent(up: number, down: number): number | null {
  const total = up + down
  return total === 0 ? null : Math.round((up / total) * 100)
}

/** A query-string filter kept only when it is one of the allowed values. */
export function pickFilter<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : null
}

/** A `before` cursor (ISO timestamp) or null. */
export function pickBefore(value: unknown): string | null {
  return typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value)) ? value : null
}

export const THUMBS_DOWN_REASONS: Record<string, string> = {
  wrong_numbers: "Wrong numbers",
  not_helpful: "Not helpful",
  too_long: "Too long",
  other: "Other",
  none: "No reason given",
}
