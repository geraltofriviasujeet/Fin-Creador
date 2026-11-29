import { describe, expect, it } from "vitest"
import { ledgerLookup } from "./filters"
import { accountChipText, isLentEntry } from "./format"
import type { LedgerItem, TransactionsContext } from "./types"

// Activity on money lent (web PR): "HDFC → Rahul (lent)", and such entries change only from Money lent.
const context: Pick<TransactionsContext, "accounts" | "loanAccounts" | "categories"> = {
  accounts: [
    { id: "hdfc", kind: "bank", bankType: "savings", label: "HDFC", currency: "INR", openingBalanceMinor: 0, openingBalanceDate: "2026-11-01", inflowMinor: 0, outflowMinor: 0, archived: false },
  ],
  loanAccounts: [
    { id: "car", label: "Car loan (loan)", archived: false },
    { id: "rahul", label: "Rahul (lent)", archived: false, lent: true },
  ],
  categories: [],
}
const lookup = ledgerLookup(context)
const item = (over: Partial<LedgerItem>): LedgerItem =>
  ({ id: "t", type: "transfer", amountMinor: 5_000_00, currency: "INR", occurredOn: "2026-11-29", accountId: "hdfc", counterAccountId: null, categoryId: null, voided: false, replacesId: null, note: null, paymentMode: null, createdAt: "", voidReason: null, ...over }) as LedgerItem

describe("money lent in Activity", () => {
  it("labels a lending as HDFC → Rahul (lent)", () => {
    expect(accountChipText(item({ counterAccountId: "rahul" }), lookup)).toBe("HDFC → Rahul (lent)")
  })

  it("marks lending, money back and the write-off as Money lent's own entries, nothing else", () => {
    expect(isLentEntry(item({ counterAccountId: "rahul" }), lookup)).toBe(true)
    expect(isLentEntry(item({ accountId: "rahul", counterAccountId: "hdfc" }), lookup)).toBe(true)
    expect(isLentEntry(item({ type: "expense", accountId: "rahul" }), lookup)).toBe(true)
    expect(isLentEntry(item({ counterAccountId: "car" }), lookup)).toBe(false)
    expect(isLentEntry(item({ type: "expense" }), lookup)).toBe(false)
  })
})
