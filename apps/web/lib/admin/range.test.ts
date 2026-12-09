import { describe, expect, it } from "vitest"
import { pickRange, rangeHref } from "./range"

describe("pickRange", () => {
  it.each([
    ["7", 7],
    ["30", 30],
    ["90", 90],
    [undefined, 30],
    ["14", 30],
    ["90; drop", 30],
    [["7"], 30],
  ])("%s → %i", (value, expected) => {
    expect(pickRange(value)).toBe(expected)
  })
})

describe("rangeHref", () => {
  it("leaves the default out and keeps other filters", () => {
    expect(rangeHref("/admin/users", 30)).toBe("/admin/users")
    expect(rangeHref("/admin/users", 7)).toBe("/admin/users?range=7")
    expect(rangeHref("/admin/feedback", 90, { kind: "bug", status: null })).toBe("/admin/feedback?kind=bug&range=90")
  })
})
