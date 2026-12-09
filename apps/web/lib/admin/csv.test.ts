import { describe, expect, it } from "vitest"
import { csvFilename, toCsv } from "./csv"

describe("toCsv", () => {
  it("writes a header and rows with CRLF line ends", () => {
    expect(toCsv(["Day", "People"], [["2026-12-09", 5], ["2026-12-10", "<5"]])).toBe("Day,People\r\n2026-12-09,5\r\n2026-12-10,<5\r\n")
  })

  it("quotes commas, quotes and line breaks", () => {
    expect(toCsv(["a"], [['say "hi", then\nbye']])).toBe('a\r\n"say ""hi"", then\nbye"\r\n')
  })

  it("never lets a cell run as a spreadsheet formula", () => {
    expect(toCsv(["a"], [["=HYPERLINK(1)"], ["+1"], ["@x"], ["-2+3"]])).toBe("a\r\n'=HYPERLINK(1)\r\n'+1\r\n'@x\r\n'-2+3\r\n")
  })

  it("keeps numbers as numbers and empties nulls", () => {
    expect(toCsv(["a", "b", "c"], [[-1.5, null, Number.NaN]])).toBe("a,b,c\r\n-1.5,,\r\n")
  })
})

describe("csvFilename", () => {
  it("is letters, digits and dashes", () => {
    expect(csvFilename("Admin Sign-ups / day", "30d")).toBe("admin-sign-ups-day-30d.csv")
  })
})
