import type { DueItem, LoanItem } from "@fin-creador/api";
import { describe, expect, it } from "vitest";
import { bpsToInput, dueAmount, emisPaid, emisPaidText, loanBadgeTag, payEffect, payableIds, ratePercent } from "./loans-text";

const due = (over: Partial<DueItem>): DueItem =>
  ({ id: "d", kind: "loan_emi", status: "pending", notNeeded: false, dueDate: "2026-12-05", split: null, amountMinor: 1_000_00, ...over }) as DueItem;

describe("loan words on the phone", () => {
  it("writes the rate without Intl", () => {
    expect(ratePercent(850)).toBe("8.5%");
    expect(ratePercent(1000)).toBe("10%");
    expect(ratePercent(1075)).toBe("10.75%");
    expect(ratePercent(5)).toBe("0.05%");
    expect(bpsToInput(0)).toBe("0");
  });

  it("says the status in words; red only when overdue", () => {
    expect(loanBadgeTag("overdue")).toEqual({ label: "Overdue", tone: "danger" });
    expect(loanBadgeTag("due")).toEqual({ label: "Due", tone: "caution" });
    expect(loanBadgeTag("paid").tone).toBe("neutral");
  });

  it("counts EMIs paid, leaving out interest-only months and EMIs not needed", () => {
    const items = [
      due({ id: "i1", kind: "loan_interest", status: "paid" }),
      due({ id: "1", status: "paid" }),
      due({ id: "2", status: "paid" }),
      due({ id: "3" }),
      due({ id: "4", notNeeded: true }),
    ];
    const paid = emisPaid({ items });
    expect(paid).toEqual({ paid: 2, total: 3 });
    expect(emisPaidText(paid)).toBe("2 of 3 EMIs paid");
    expect(emisPaidText({ paid: 0, total: 1 })).toBe("0 of 1 EMI paid");
  });

  it("shows the amount offered when paying, else the schedule amount", () => {
    expect(dueAmount(due({ split: { principalMinor: 800_00, interestMinor: 250_00, feesMinor: 0, totalMinor: 1_050_00 } as DueItem["split"] }))).toBe(1_050_00);
    expect(dueAmount(due({}))).toBe(1_000_00);
  });

  it("offers Pay on the next EMI and overdue ones, never on an archived loan", () => {
    const items = [due({ id: "old", dueDate: "2026-10-05" }), due({ id: "next", dueDate: "2026-11-05" }), due({ id: "later", dueDate: "2026-12-05" })];
    const loan = { loan: { archivedAt: null }, items, next: items[1]! } as unknown as LoanItem;
    expect([...payableIds(loan, "2026-11-01")].sort()).toEqual(["next", "old"]);
    expect(payableIds({ ...loan, loan: { archivedAt: "2026-11-01T00:00:00Z" } } as unknown as LoanItem, "2026-11-01").size).toBe(0);
  });
});

describe("Pay sheet before → after", () => {
  const loan = { outstandingMinor: 5_00_000_00, pendingCapitalisedMinor: 0 };

  it("takes the total from the account and the principal off the loan", () => {
    expect(payEffect({ balanceMinor: 50_000_00, accountId: "a", item: { kind: "loan_emi" }, loan, principalMinor: 8_000_00, totalMinor: 11_000_00 })).toEqual({
      accountBeforeMinor: 50_000_00,
      accountAfterMinor: 39_000_00,
      owedBeforeMinor: 5_00_000_00,
      owedAfterMinor: 4_92_000_00,
    });
  });

  it("goes below zero when the account can't cover it (the shortfall)", () => {
    expect(payEffect({ balanceMinor: 5_000_00, accountId: "a", item: { kind: "loan_emi" }, loan, principalMinor: 8_000_00, totalMinor: 11_000_00 }).accountAfterMinor).toBe(-6_000_00);
  });

  it("adds moratorium interest still waiting when the first EMI is paid", () => {
    const e = payEffect({ balanceMinor: 0, accountId: "a", item: { kind: "loan_emi" }, loan: { outstandingMinor: 1_00_000_00, pendingCapitalisedMinor: 2_000_00 }, principalMinor: 1_000_00, totalMinor: 1_000_00 });
    expect(e.owedBeforeMinor).toBe(1_02_000_00);
    expect(e.owedAfterMinor).toBe(1_01_000_00);
  });

  it("puts a changed payment's old total and principal back first", () => {
    const payment = { accountId: "a", principalMinor: 8_000_00, interestMinor: 3_000_00, feesMinor: 0 };
    const same = payEffect({ balanceMinor: 39_000_00, accountId: "a", item: { kind: "loan_emi" }, loan: { outstandingMinor: 4_92_000_00, pendingCapitalisedMinor: 0 }, principalMinor: 9_000_00, totalMinor: 12_000_00, payment });
    expect(same).toEqual({ accountBeforeMinor: 50_000_00, accountAfterMinor: 38_000_00, owedBeforeMinor: 5_00_000_00, owedAfterMinor: 4_91_000_00 });
    const other = payEffect({ balanceMinor: 20_000_00, accountId: "b", item: { kind: "loan_emi" }, loan: { outstandingMinor: 4_92_000_00, pendingCapitalisedMinor: 0 }, principalMinor: 8_000_00, totalMinor: 11_000_00, payment });
    expect(other.accountBeforeMinor).toBe(20_000_00);
  });
});
