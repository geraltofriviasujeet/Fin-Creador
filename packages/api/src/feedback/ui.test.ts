import { describe, expect, it } from "vitest"
import { charCount, romaThumbTap, toggleStar } from "./ui"

describe("romaThumbTap", () => {
  it("saves 👍 at once and opens nothing", () => {
    expect(romaThumbTap(null, "up")).toEqual({ save: "up", openDetails: false })
    expect(romaThumbTap("down", "up")).toEqual({ save: "up", openDetails: false })
  })

  it("does nothing on 👍 again (a rating is never removed)", () => {
    expect(romaThumbTap("up", "up")).toEqual({ save: null, openDetails: false })
  })

  it("saves 👎 at once and opens the details sheet", () => {
    expect(romaThumbTap(null, "down")).toEqual({ save: "down", openDetails: true })
    expect(romaThumbTap("up", "down")).toEqual({ save: "down", openDetails: true })
  })

  it("reopens the sheet on 👎 again without saving twice", () => {
    expect(romaThumbTap("down", "down")).toEqual({ save: null, openDetails: true })
  })
})

describe("toggleStar", () => {
  it("sets, changes and clears", () => {
    expect(toggleStar("", 4)).toBe("4")
    expect(toggleStar("4", 2)).toBe("2")
    expect(toggleStar("2", 2)).toBe("")
  })
})

describe("charCount", () => {
  it("groups thousands without Intl", () => {
    expect(charCount("", 1000)).toBe("0 / 1,000")
    expect(charCount("a".repeat(12), 300)).toBe("12 / 300")
  })
})
