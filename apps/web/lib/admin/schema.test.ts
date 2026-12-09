import { describe, expect, it } from "vitest"
import { FEEDBACK_KINDS, engagementSchema, errorsSchema, happyPercent, overviewSchema, pickBefore, pickFilter } from "./schema"

describe("admin result shapes (15a-2)", () => {
  const overview = {
    today: "2026-12-09",
    from: "2026-11-10",
    people: { total: 12, new: null },
    active: { dau: null, wau: 6, mau: 9, range: 9 },
    daily: [{ day: "2026-12-09", count: null }],
    platforms: [{ platform: "web", people: 5 }],
    versions: [{ platform: "android", app_version: "1.0.0", people: null }],
    events: { errors: 3, roma_questions: 2, feedback: 1, feedback_new: 1 },
  }

  it("accepts the overview the database returns, small groups as null", () => {
    expect(overviewSchema.safeParse(overview).success).toBe(true)
  })

  it("refuses a changed or broken shape instead of showing wrong numbers", () => {
    expect(overviewSchema.safeParse({ ...overview, people: { total: -1, new: 0 } }).success).toBe(false)
    expect(overviewSchema.safeParse({ ...overview, daily: [{ day: "9 Dec", count: 1 }] }).success).toBe(false)
    // Events are never hidden: a null error count is a broken result.
    expect(overviewSchema.safeParse({ ...overview, events: { ...overview.events, errors: null } }).success).toBe(false)
    expect(errorsSchema.safeParse({ today: "2026-12-09", from: "2026-12-03", total: 0, platforms: [], groups: [], daily: [] }).success).toBe(false)
  })

  it("accepts features that are not tracked yet", () => {
    const engagement = {
      today: "2026-12-09",
      from: "2026-12-03",
      active: 6,
      features: [
        { feature: "feedback", tracked: true, people: 5, pct: 83.3 },
        { feature: "roma", tracked: true, people: null, pct: null },
        { feature: "app_lock", tracked: false },
      ],
      entries: [{ day: "2026-12-09", expense: 4, income: 1, transfer: 0 }],
    }
    expect(engagementSchema.safeParse(engagement).success).toBe(true)
    expect(engagementSchema.safeParse({ ...engagement, features: [{ feature: "x", tracked: true, people: 5, pct: 120 }] }).success).toBe(false)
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
