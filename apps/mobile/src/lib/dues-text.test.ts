import type { BorrowingItem, CardItem, StatutoryItem } from "@fin-creador/api";
import { describe, expect, it } from "vitest";
import {
  borrowingDueText,
  borrowingSubtitle,
  borrowingTag,
  cardPayIntro,
  cardSubtitle,
  cardTag,
  limitLevelText,
  limitUsedText,
  minimumLeftMinor,
  paymentLine,
  returnPlanText,
  statutorySubtitle,
  statutoryTag,
} from "./dues-text";

// Demo figures only.
const card = (over: Partial<CardItem> = {}) =>
  ({
    name: "HDFC Freedom",
    card: { issuer: "HDFC Bank", currency: "INR", limitMinor: 1_00_000_00 },
    badge: "due",
    latestBill: null,
    pendingBill: null,
    owedMinor: 12_000_00,
    utilisation: { bps: 4_250, level: "ok" },
    ...over,
  }) as CardItem;

const borrowing = (over: Partial<BorrowingItem["borrowing"]> = {}, item: Partial<BorrowingItem> = {}) =>
  ({
    borrowing: { currency: "INR", returnOn: "2026-12-05", returnPlan: "instalments", instalmentCount: 3, relationship: "friends", reason: "Bike repair", ...over },
    due: { status: "pending", seq: 2, remainingMinor: 1_000_00, dueDate: "2027-01-05" },
    badge: "due",
    ...item,
  }) as BorrowingItem;

describe("card dues words", () => {
  it("tags a card with the web's wording, red only when overdue", () => {
    expect(cardTag(card())).toEqual({ label: "Due", tone: "caution" });
    expect(cardTag(card({ badge: "overdue" }))).toEqual({ label: "Overdue", tone: "danger" });
    expect(cardTag(card({ badge: "paid" }))).toEqual({ label: "Paid", tone: "positive" });
    expect(cardTag(card({ badge: "no_bill" }))).toEqual({ label: "No bill yet", tone: "neutral" });
    expect(cardTag(card({ badge: "part_paid", latestBill: { leftMinor: 2_000_00 } as CardItem["latestBill"] })).label).toBe("Part-paid, ₹2,000 left");
  });

  it("says the limit used without Intl, and the level in words", () => {
    expect(limitUsedText(card())).toBe("42% of ₹1,00,000");
    expect(limitLevelText(card())).toBeNull();
    expect(limitLevelText(card({ utilisation: { bps: 8_500, level: "high" } }))).toBe("Near limit");
    expect(limitLevelText(card({ utilisation: { bps: 10_500, level: "over" } }))).toBe("Over limit");
  });

  it("names the issuer only when the card's name isn't it", () => {
    expect(cardSubtitle(card())).toBe("HDFC Bank · credit card");
    expect(cardSubtitle(card({ name: "HDFC Bank" }))).toBe("Credit card");
  });

  it("offers what is left of the minimum, never more than the card owes", () => {
    expect(minimumLeftMinor({ minimumDueMinor: 1_000_00, paidMinor: 400_00 }, 12_000_00)).toBe(600_00);
    expect(minimumLeftMinor({ minimumDueMinor: 1_000_00, paidMinor: 1_500_00 }, 12_000_00)).toBe(0);
    expect(minimumLeftMinor({ minimumDueMinor: 1_000_00, paidMinor: 0 }, 300_00)).toBe(300_00);
    expect(minimumLeftMinor({ minimumDueMinor: null, paidMinor: 0 }, 300_00)).toBe(0);
    expect(minimumLeftMinor(null, 300_00)).toBe(0);
  });

  it("introduces Pay card with the bill, or what is owed", () => {
    expect(cardPayIntro(card())).toBe("You owe ₹12,000.");
    const bill = { amountDueMinor: 12_000_00, dueDate: "2026-12-05", paidMinor: 2_000_00 } as CardItem["pendingBill"];
    expect(cardPayIntro(card({ pendingBill: bill }))).toBe("Bill ₹12,000, due 5 Dec 2026; ₹2,000 paid so far.");
  });
});

describe("money borrowed words", () => {
  it("tags, describes and plans as the web does", () => {
    expect(borrowingTag({ badge: "overdue" })).toEqual({ label: "Overdue", tone: "danger" });
    expect(borrowingTag({ badge: "repaid" })).toEqual({ label: "Repaid", tone: "positive" });
    expect(borrowingSubtitle(borrowing().borrowing)).toBe("Friends · Bike repair");
    expect(borrowingSubtitle(borrowing({ relationship: null, reason: null }).borrowing)).toBe("Borrowed");
    expect(returnPlanText(borrowing().borrowing)).toBe("3 monthly instalments from 5 Dec 2026");
    expect(returnPlanText(borrowing({ returnPlan: "once" }).borrowing)).toBe("One-time settlement on 5 Dec 2026");
    expect(returnPlanText(borrowing({ returnOn: null }).borrowing)).toBe("No return date");
  });

  it("says the next due, or that all are paid", () => {
    expect(borrowingDueText(borrowing())).toBe("Instalment 2 of 3: ₹1,000 due 5 Jan 2027");
    expect(borrowingDueText(borrowing({ returnPlan: "once" }))).toBe("₹1,000 due 5 Jan 2027");
    expect(borrowingDueText(borrowing({}, { due: { status: "paid" } as BorrowingItem["due"] }))).toBe("All instalments paid");
    expect(borrowingDueText(borrowing({}, { due: null }))).toBe("No return date");
  });

  it("writes a payment line with its interest", () => {
    expect(paymentLine({ principalMinor: 1_000_00, interestMinor: 50_00, paidOn: "2026-11-12", accountName: "HDFC Bank", kind: "free" }, "INR")).toBe(
      "₹1,050 · 12 Nov 2026 from HDFC Bank · interest ₹50",
    );
    expect(paymentLine({ principalMinor: 5_000_00, interestMinor: 0, paidOn: "2026-11-12", accountName: "HDFC Bank", kind: "bill" }, "INR")).toBe("₹5,000 · 12 Nov 2026 from HDFC Bank · bill");
  });
});

describe("statutory dues words", () => {
  const due = (over: Partial<StatutoryItem["due"]> = {}, item: Partial<StatutoryItem> = {}) =>
    ({ name: "Signal jump", typeLabel: "Fine", due: { dueType: "fine", currency: "INR", vehicleKind: "two_wheeler", issuedCity: "Pune", issuedState: "Maharashtra", ...over }, badge: "due", leftMinor: 1_000_00, paidMinor: 0, ...item }) as StatutoryItem;

  it("describes a fine by vehicle and place, and tags what is left", () => {
    expect(statutorySubtitle(due())).toBe("Fine · Two-wheeler · Pune");
    expect(statutorySubtitle(due({ vehicleKind: null, issuedCity: null }))).toBe("Fine · Maharashtra");
    expect(statutorySubtitle(due({ dueType: "income_tax" }, { name: "Income tax", typeLabel: "Income tax" }))).toBe("Statutory due");
    expect(statutoryTag(due())).toEqual({ label: "Due", tone: "caution" });
    expect(statutoryTag(due({}, { badge: "part_paid", paidMinor: 500_00, leftMinor: 500_00 }))).toEqual({ label: "Part-paid, ₹500 left", tone: "caution" });
    expect(statutoryTag(due({}, { badge: "overdue" }))).toEqual({ label: "Overdue", tone: "danger" });
  });
});
