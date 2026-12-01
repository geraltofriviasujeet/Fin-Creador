import type { LoansView, ReminderEntry } from "@fin-creador/api";
import { describe, expect, it, vi } from "vitest";

// loans-data reads the Supabase client only inside its hooks; keep react-native out of the test.
vi.mock("./supabase", () => ({ getSupabase: () => null }));

const { hasLiabilities, reminderHref } = await import("./due-soon");

const base: ReminderEntry = {
  id: "r1",
  source: "loan",
  name: "Car loan",
  label: "EMI 3",
  dueDate: "2026-11-30",
  plannedOn: null,
  plannedAccountName: null,
  amountMinor: 1_000_00,
  currency: "INR",
  reason: "due_today",
  daysOverdue: 0,
  loanItem: null,
  cardId: null,
  billId: null,
  borrowingId: null,
  statutoryDueId: null,
  lendingId: null,
} as ReminderEntry;

describe("reminderHref: the sheet the web's Due soon opens", () => {
  it("a loan EMI opens Pay for that instalment", () => {
    const r = { ...base, loanItem: { id: "due-9" } } as unknown as ReminderEntry;
    expect(reminderHref(r)).toEqual({ pathname: "/sheets/loan-pay", params: { action: "pay", id: "due-9" } });
  });
  it("money lent opens Received money", () => {
    expect(reminderHref({ ...base, source: "lent", lendingId: "l1" })).toEqual({ pathname: "/sheets/lent", params: { action: "receive", id: "l1" } });
  });
  it("a card bill opens Pay card; a statement to add opens Enter statement", () => {
    expect(reminderHref({ ...base, source: "card", cardId: "c1" })).toEqual({ pathname: "/sheets/loan-pay", params: { kind: "card", action: "pay", id: "c1" } });
    expect(reminderHref({ ...base, source: "card", cardId: "c1", reason: "statement" })).toEqual({ pathname: "/sheets/card", params: { action: "statement", id: "c1" } });
  });
  it("a borrowing instalment opens Repay for that instalment; a statutory due opens Pay", () => {
    expect(reminderHref({ ...base, id: "inst-2", source: "borrowing", borrowingId: "b1" })).toEqual({
      pathname: "/sheets/loan-pay",
      params: { kind: "borrowing", action: "pay", id: "b1", due: "inst-2" },
    });
    expect(reminderHref({ ...base, source: "statutory", statutoryDueId: "s1" })).toEqual({ pathname: "/sheets/loan-pay", params: { kind: "statutory", action: "pay", id: "s1" } });
  });
  it("nothing to act on gives no button", () => {
    expect(reminderHref(base)).toBeNull();
  });
});

describe("hasLiabilities: Due soon shows once there is something on the page", () => {
  const empty = { loans: [], shortTerm: { cards: [], borrowings: [] }, statutory: { dues: [] }, lent: { lendings: [] } } as unknown as LoansView;
  it("is false for an empty page and true for a loan, a card, a due or open money lent", () => {
    expect(hasLiabilities(empty)).toBe(false);
    expect(hasLiabilities({ ...empty, loans: [{}] } as unknown as LoansView)).toBe(true);
    expect(hasLiabilities({ ...empty, shortTerm: { cards: [{}], borrowings: [] } } as unknown as LoansView)).toBe(true);
    expect(hasLiabilities({ ...empty, statutory: { dues: [{}] } } as unknown as LoansView)).toBe(true);
    expect(hasLiabilities({ ...empty, lent: { lendings: [{ status: "settled" }] } } as unknown as LoansView)).toBe(false);
    expect(hasLiabilities({ ...empty, lent: { lendings: [{ status: "open" }] } } as unknown as LoansView)).toBe(true);
  });
});
