import { describe, expect, it } from "vitest"
import { FEEDBACK_KINDS, errorsSchema, happyPercent, overviewSchema, pickBefore, pickFilter } from "./schema"

describe("admin result shapes (15a)", () => {
  const overview = {
    today: "2026-12-09",
    signups: { total: 3, last7: 1, last30: 2 },
    active: { today: 1, last7: 2, last30: 2 },
    platforms: [{ platform: "web", today: 1, last7: 1, last30: 1 }],
    versions: [{ platform: "android", app_version: "1.0.0", users: 1 }],
    daily: [{ day: "2026-12-09", count: 1 }],
  }

  it("accepts the overview the database returns", () => {
    expect(overviewSchema.safeParse(overview).success).toBe(true)
  })

  it("refuses a changed or broken shape instead of showing wrong numbers", () => {
    expect(overviewSchema.safeParse({ ...overview, signups: { total: -1, last7: 0, last30: 0 } }).success).toBe(false)
    expect(overviewSchema.safeParse({ ...overview, daily: [{ day: "9 Dec", count: 1 }] }).success).toBe(false)
    expect(errorsSchema.safeParse({ totals: { last7: 0 }, platforms: [], groups: [], daily: [] }).success).toBe(false)
  })
})

describe("happyPercent", () => {
  it.each([
    [0, 0, null],
    [3, 1, 75],
    [1, 2, 33],
    [0, 4, 0],
  ])("%i up, %i down → %s", (up, down, expected) => {
    expect(happyPercent(up, down)).toBe(expected)
  })
})

describe("query filters", () => {
  it("keeps only known values", () => {
    expect(pickFilter("bug", FEEDBACK_KINDS)).toBe("bug")
    expect(pickFilter("drop table", FEEDBACK_KINDS)).toBeNull()
    expect(pickFilter(["bug"], FEEDBACK_KINDS)).toBeNull()
    expect(pickBefore("2026-12-09T10:00:00.000Z")).toBe("2026-12-09T10:00:00.000Z")
    expect(pickBefore("yesterday")).toBeNull()
  })
})
