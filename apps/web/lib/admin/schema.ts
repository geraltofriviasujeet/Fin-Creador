import { z } from "zod"

// Shapes of the admin functions' JSON results (migration 20261210120000_admin.sql). Parsed
// before rendering, so a changed function shows "couldn't load" instead of wrong numbers.

const count = z.number().int().nonnegative()
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const series = z.array(z.object({ day, count }))

export const overviewSchema = z.object({
  today: day,
  signups: z.object({ total: count, last7: count, last30: count }),
  active: z.object({ today: count, last7: count, last30: count }),
  platforms: z.array(z.object({ platform: z.string(), today: count, last7: count, last30: count })),
  versions: z.array(z.object({ platform: z.string(), app_version: z.string(), users: count })),
  daily: series,
})
export type AdminOverview = z.infer<typeof overviewSchema>

export const romaQualitySchema = z.object({
  ratings: z.object({ up7: count, down7: count, up30: count, down30: count }),
  reasons: z.array(z.object({ reason: z.string(), count })),
  daily: series,
  spend: z.object({ month_usd: z.number().nonnegative(), cap_usd: z.number().nonnegative().nullable() }),
})
export type AdminRomaQuality = z.infer<typeof romaQualitySchema>

export const errorsSchema = z.object({
  totals: z.object({ last7: count, last30: count }),
  platforms: z.array(z.object({ platform: z.string(), last7: count, last30: count })),
  groups: z.array(
    z.object({ error_code: z.string(), screen: z.string(), platform: z.string(), app_version: z.string(), last7: count, last30: count })
  ),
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
