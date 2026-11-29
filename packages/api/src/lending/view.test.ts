import { describe, expect, it } from "vitest"
import { buildLoansView } from "../loans/view"
import type { LendingsData } from "./load"
import { lending } from "./test-lending"
import { LENDING_DUE_SOON_DAYS, LENDING_TAG_LABEL, dueBack, lendingReminders, lendingTag } from "./view"

// Money lent's tags, reminders and Coming up rows (web PR). Demo figures only: Rahul ₹5,000.
const today = "2026-11-29"


describe("lendingTag", () => {
  it("is Overdue after the return date, Due today on it and Due soon 1 to 7 days before it", () => {
    expect(lendingTag(lending({ expectedOn: "2026-11-28" }), today)).toBe("overdue")
    expect(lendingTag(lending({ expectedOn: today }), today)).toBe("due_today")
    expect(LENDING_TAG_LABEL.due_today).toBe("Due today")
    expect(lendingTag(lending({ expectedOn: "2026-11-30" }), today)).toBe("due_soon")
    expect(lendingTag(lending({ expectedOn: "2026-12-06" }), today)).toBe("due_soon")
    expect(LENDING_DUE_SOON_DAYS).toBe(7)
    expect(lendingTag(lending({ expectedOn: "2026-12-07" }), today)).toBeNull()
  })

  it("has no tag without a return date, or once settled or written off", () => {
    expect(lendingTag(lending({ expectedOn: null }), today)).toBeNull()
    expect(lendingTag(lending({ expectedOn: "2026-11-01", status: "settled", owedMinor: 0 }), today)).toBeNull()
    expect(lendingTag(lending({ expectedOn: "2026-11-01", status: "written_off", owedMinor: 0 }), today)).toBeNull()
  })
})

describe("lendingReminders (the bell)", () => {
  it("reminds overdue, due today and due tomorrow, as other dues, with what is still owed", () => {
    const r = lendingReminders(
      [
        lending({ id: "a", person: "Asha", expectedOn: "2026-11-26", owedMinor: 2_000_00 }),
        lending({ id: "b", person: "Bala", expectedOn: today }),
        lending({ id: "c", person: "Chitra", expectedOn: "2026-11-30" }),
        lending({ id: "d", person: "Dev", expectedOn: "2026-12-01" }),
        lending({ id: "e", person: "Esha", expectedOn: null }),
        lending({ id: "f", person: "Farah", expectedOn: "2026-11-01", status: "settled", owedMinor: 0 }),
      ],
      today,
    )
    expect(r.map((x) => [x.item.lending.person, x.reason, x.daysOverdue, x.item.amountDueMinor])).toEqual([
      ["Asha", "overdue", 3, 2_000_00],
      ["Bala", "due_today", 0, 5_000_00],
      ["Chitra", "due_tomorrow", 0, 5_000_00],
    ])
  })

  it("join the Loans view's reminders, opening the lending", () => {
    const lent: LendingsData = { lendings: [lending({ expectedOn: today })], owedToYouMinor: 5_000_00, currency: "INR" }
    const view = buildLoansView({ today, currency: "INR", loans: [], dueItems: [], payments: [], accounts: [], lendings: lent })
    expect(view.lent).toBe(lent)
    expect(view.reminders).toEqual([
      expect.objectContaining({ id: "lent-rahul", source: "lent", name: "Rahul", label: "Money lent", reason: "due_today", amountMinor: 5_000_00, lendingId: "rahul" }),
    ])
    expect(buildLoansView({ today, currency: "INR", loans: [], dueItems: [], payments: [], accounts: [] }).lent).toBeNull()
  })
})

describe("dueBack (Coming up)", () => {
  it("lists open lendings expected back by the end date, overdue first, never settled ones", () => {
    const rows = dueBack(
      [
        lending({ id: "late", person: "Asha", expectedOn: "2026-11-25", owedMinor: 1_500_00 }),
        lending({ id: "soon", person: "Bala", expectedOn: "2026-12-10" }),
        lending({ id: "far", person: "Chitra", expectedOn: "2027-02-01" }),
        lending({ id: "none", person: "Dev", expectedOn: null }),
        lending({ id: "done", person: "Esha", expectedOn: "2026-12-01", status: "settled", owedMinor: 0 }),
      ],
      today,
      "2026-12-29",
    )
    expect(rows).toEqual([
      { lendingId: "late", person: "Asha", expectedOn: "2026-11-25", owedMinor: 1_500_00, currency: "INR", overdue: true },
      { lendingId: "soon", person: "Bala", expectedOn: "2026-12-10", owedMinor: 5_000_00, currency: "INR", overdue: false },
    ])
  })
})
