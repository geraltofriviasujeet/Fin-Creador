// The date range on every admin page (15a-2): the last 7, 30 or 90 of the admin's own days,
// today included, from ?range=. Anything else is the default, 30.

export const RANGES = [7, 30, 90] as const
export type AdminRange = (typeof RANGES)[number]
export const DEFAULT_RANGE: AdminRange = 30

export function pickRange(value: unknown): AdminRange {
  const n = typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : NaN
  return (RANGES as readonly number[]).includes(n) ? (n as AdminRange) : DEFAULT_RANGE
}

/** The query string for a page in a range, keeping the page's other filters. */
export function rangeHref(path: string, range: AdminRange, keep: Record<string, string | null> = {}): string {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(keep)) if (v) params.set(k, v)
  if (range !== DEFAULT_RANGE) params.set("range", String(range))
  const q = params.toString()
  return q ? `${path}?${q}` : path
}
