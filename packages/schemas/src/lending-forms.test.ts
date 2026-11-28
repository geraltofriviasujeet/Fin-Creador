import { describe, expect, it } from "vitest";
import { lendFormSchema, lendingDetailsFormSchema, lendingMoneyFormSchema, lentReceiptFormSchema } from "./lending-forms";
import type { PayingAccount } from "./loan-forms";

// Demo figures only. ₹1 = 100 paise.
const TODAY = "2026-11-29";
const KEY = "a1000000-0000-4000-8000-000000000001";
const LENDING = "b1000000-0000-4000-8000-000000000001";
const accounts: PayingAccount[] = [
  { id: "hdfc", name: "HDFC Bank", currency: "INR", balanceMinor: 95_000_00, openingBalanceDate: "2026-10-01" },
  { id: "cash", name: "Cash in hand", currency: "INR", balanceMinor: 50_00, openingBalanceDate: "2026-11-20" },
  { id: "wise", name: "Wise", currency: "USD", balanceMinor: 100_00, openingBalanceDate: "2026-10-01" },
];

type Parsed = { success: true } | { success: false; error: { issues: { path: PropertyKey[]; message: string; params?: unknown }[] } };
const errors = (r: Parsed) => (r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message])));

describe("lendFormSchema", () => {
  const schema = lendFormSchema({ today: TODAY, currency: "INR", accounts });
  const base = { person: " Rahul ", amount: "5,000", accountId: "hdfc", lentOn: "2026-11-28", expectedOn: "2026-12-15", note: " Trip ", idempotencyKey: KEY };

  it("reads Rahul's ₹5,000 from HDFC on 28 Nov, back by 15 Dec", () => {
    expect(schema.parse(base)).toEqual({
      person: "Rahul",
      amountMinor: 5_000_00,
      accountId: "hdfc",
      lentOn: "2026-11-28",
      expectedOn: "2026-12-15",
      note: "Trip",
      allowShortfall: false,
      idempotencyKey: KEY,
    });
  });

  it("defaults the date to today; return date and note are optional", () => {
    expect(schema.parse({ ...base, lentOn: "", expectedOn: "", note: "" })).toMatchObject({ lentOn: TODAY, expectedOn: null, note: null });
  });

  it("refuses digits in the name and account-like numbers in the note", () => {
    expect(errors(schema.safeParse({ ...base, person: "Rahul 2" }))).toHaveProperty("person");
    expect(errors(schema.safeParse({ ...base, note: "a/c 12345" }))).toHaveProperty("note");
    expect(errors(schema.safeParse({ ...base, person: "" }))).toEqual({ person: "Enter who you lent it to" });
  });

  it("checks the dates and the account", () => {
    expect(errors(schema.safeParse({ ...base, lentOn: "2026-11-30" }))).toEqual({ lentOn: "The date can't be in the future" });
    expect(errors(schema.safeParse({ ...base, expectedOn: "2026-11-27" }))).toEqual({ expectedOn: "The return date can't be before you lent the money" });
    expect(errors(schema.safeParse({ ...base, accountId: "cash", amount: "10", lentOn: "2026-11-01" }))).toEqual({
      lentOn: "That date is before this account's opening balance",
    });
    expect(errors(schema.safeParse({ ...base, accountId: "wise" }))).toEqual({ accountId: "Choose an account in INR" });
    expect(errors(schema.safeParse({ ...base, accountId: "rahul-lent" }))).toEqual({ accountId: "Choose the account the money came from" });
  });

  it("asks before lending more than the account holds, then lends anyway", () => {
    const short = schema.safeParse({ ...base, accountId: "cash", amount: "1,000", lentOn: TODAY });
    expect(short.success).toBe(false);
    const issue = short.success ? null : short.error.issues[0];
    expect(issue?.message).toBe("You need ₹950 more in Cash in hand to lend this");
    expect((issue as { params?: { shortfallMinor?: number } }).params?.shortfallMinor).toBe(950_00);
    expect(schema.parse({ ...base, accountId: "cash", amount: "1,000", lentOn: TODAY, allowShortfall: "true" }).allowShortfall).toBe(true);
  });
});

describe("lendingDetailsFormSchema", () => {
  const schema = lendingDetailsFormSchema({ today: TODAY, lentOn: "2026-11-01", currentExpectedOn: "2026-11-15" });
  it("keeps a past return date unchanged but refuses a new past one", () => {
    expect(schema.parse({ lendingId: LENDING, person: "Rahul K", expectedOn: "2026-11-15", note: "" })).toEqual({
      lendingId: LENDING,
      person: "Rahul K",
      expectedOn: "2026-11-15",
      note: null,
    });
    expect(errors(schema.safeParse({ lendingId: LENDING, person: "Rahul", expectedOn: "2026-11-20" }))).toEqual({ expectedOn: "Choose today or a later date" });
    expect(schema.parse({ lendingId: LENDING, person: "Rahul", expectedOn: "" }).expectedOn).toBeNull();
  });
});

describe("lendingMoneyFormSchema", () => {
  const schema = lendingMoneyFormSchema({
    today: TODAY,
    currency: "INR",
    accounts,
    receivedMinor: 2_000_00,
    firstBackOn: "2026-11-25",
    expectedOn: "2026-12-15",
    old: { accountId: "hdfc", amountMinor: 5_000_00 },
  });
  const base = { lendingId: LENDING, amount: "6,000", accountId: "hdfc", lentOn: "2026-11-10", idempotencyKey: KEY };

  it("changes the amount and the date", () => {
    expect(schema.parse(base)).toMatchObject({ amountMinor: 6_000_00, lentOn: "2026-11-10" });
  });

  it("not below what came back, not after the first money back", () => {
    expect(errors(schema.safeParse({ ...base, amount: "1,000" }))).toEqual({ amount: "Enter at least what has come back (₹2,000)" });
    expect(errors(schema.safeParse({ ...base, lentOn: "2026-11-26" }))).toEqual({ lentOn: "That's after money came back" });
  });

  it("counts the old amount as back in the same account for the shortfall", () => {
    expect(schema.safeParse({ ...base, amount: "1,00,000" }).success).toBe(true);
    expect(errors(schema.safeParse({ ...base, amount: "1,00,000.01" }))).toEqual({ accountId: "You need ₹0.01 more in HDFC Bank to lend this" });
  });
});

describe("lentReceiptFormSchema", () => {
  const schema = lentReceiptFormSchema({ today: TODAY, currency: "INR", accounts, lentOn: "2026-11-28", owedMinor: 3_000_00 });
  it("takes part or all of what is owed, on or after the lending date", () => {
    expect(schema.parse({ amount: "3,000", accountId: "hdfc", receivedOn: "", idempotencyKey: KEY })).toEqual({
      amountMinor: 3_000_00,
      accountId: "hdfc",
      receivedOn: TODAY,
      idempotencyKey: KEY,
    });
    expect(errors(schema.safeParse({ amount: "3,000.01", accountId: "hdfc", idempotencyKey: KEY }))).toEqual({
      amount: "That's more than is still owed (₹3,000)",
    });
    expect(errors(schema.safeParse({ amount: "100", accountId: "hdfc", receivedOn: "2026-11-27", idempotencyKey: KEY }))).toEqual({
      receivedOn: "That date is before you lent the money",
    });
    expect(errors(schema.safeParse({ amount: "100", accountId: "hdfc" }))).toEqual({ idempotencyKey: "Please reopen the form and try again" });
  });
});
