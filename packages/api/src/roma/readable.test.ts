import { describe, expect, it } from "vitest"
import { readableAnswer } from "./readable"

describe("readableAnswer", () => {
  it("writes ISO date ranges and dates in words", () => {
    expect(readableAnswer("You spent ₹400 from 2026-11-01 to 2026-11-29, across 1 expenses.")).toBe("You spent ₹400 from 1 Nov to 29 Nov 2026, across 1 expense.")
    expect(readableAnswer("Between 2025-12-01 and 2026-01-31 you spent less.")).toBe("Between 1 Dec 2025 to 31 Jan 2026 you spent less.")
    expect(readableAnswer("On 2026-02-29? No: on 2028-02-29.")).toBe("On 2026-02-29? No: on 29 Feb 2028.")
    expect(readableAnswer("The newest is ₹250 on 2026-11-28.")).toBe("The newest is ₹250 on 28 Nov 2026.")
    expect(readableAnswer("2026-11-01 to 2026-11-01")).toBe("1 Nov 2026")
  })

  it("leaves a backwards range's dates as single dates", () => {
    expect(readableAnswer("2026-11-29 to 2026-11-01")).toBe("29 Nov 2026 to 1 Nov 2026")
  })

  it("makes a count of one singular, and only one", () => {
    expect(readableAnswer("1 expenses, 1 Entries, 21 expenses, 1.5 days, 11 nights, 2 expenses")).toBe("1 expense, 1 Entry, 21 expenses, 1.5 days, 11 nights, 2 expenses")
    expect(readableAnswer("₹1,1 expenses")).toBe("₹1,1 expenses")
  })

  it("writes rupee amounts in whole rupees, rounding half up", () => {
    expect(readableAnswer("You have ₹55,359.59 left, after ₹1,20,000.50 and ₹12.4.")).toBe("You have ₹55,360 left, after ₹1,20,001 and ₹12.")
    expect(readableAnswer("Spent ₹ 999.49 and −₹250.5 back.")).toBe("Spent ₹999 and −₹251 back.")
    expect(readableAnswer("₹400 and ₹1,500 stay as they are; so does 12.5%.")).toBe("₹400 and ₹1,500 stay as they are; so does 12.5%.")
    expect(readableAnswer("A rate of ₹1.2345 per unit.")).toBe("A rate of ₹1.2345 per unit.")
  })

  it("leaves text without dates or counts alone", () => {
    expect(readableAnswer("Yes. You can reach Goa trip by March 2028.")).toBe("Yes. You can reach Goa trip by March 2028.")
  })
})
