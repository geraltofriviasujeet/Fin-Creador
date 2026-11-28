import { describe, expect, it } from "vitest";
import {
  type AccountWithActivity,
  LENT_ACCOUNT_KIND,
  LIABILITY_ACCOUNT_KINDS,
  MONEY_ACCOUNT_KINDS,
  isLentKind,
  isLiabilityKind,
  isMoneyAccountKind,
  moneyLeftFromBalances,
  summarizeHoldings,
} from "./holdings";
import { type NetWorthAccount, netWorth } from "./net-worth";
import { type SafeToSpendAccount, safeToSpend } from "./safe-to-spend";

// A lent account (money lent, migration 20261129120000) holds what someone still owes you. It
// must never count where money accounts do. The database's kind is plain text, so these tests
// pass it through the loose types the loaders read it with. Demo figures only (₹1 = 100 paise).

const lent = LENT_ACCOUNT_KIND as never;

describe("the lent account kind", () => {
  it("is neither a money account nor a liability", () => {
    expect(LENT_ACCOUNT_KIND).toBe("lent");
    expect(isLentKind("lent")).toBe(true);
    expect(isMoneyAccountKind("lent")).toBe(false);
    expect(isLiabilityKind("lent")).toBe(false);
    expect(MONEY_ACCOUNT_KINDS).not.toContain("lent");
    expect(LIABILITY_ACCOUNT_KINDS as readonly string[]).not.toContain("lent");
    for (const kind of [...MONEY_ACCOUNT_KINDS, ...LIABILITY_ACCOUNT_KINDS]) expect(isLentKind(kind)).toBe(false);
  });
});

const activity = (id: string, kind: AccountWithActivity["kind"], openingMinor: number): AccountWithActivity => ({
  id,
  kind,
  bankType: kind === "bank" ? "savings" : null,
  currency: "INR",
  openingBalanceMinor: openingMinor,
  openingBalanceDate: "2026-11-01",
  archived: false,
  inflowMinor: 0,
  outflowMinor: 0,
});

describe("Total available and the Income page's accounts", () => {
  it("leave a lent account out of the total and the rows", () => {
    const rahul = { ...activity("rahul", lent, 0), inflowMinor: 5_000_00 };
    const summary = summarizeHoldings([activity("hdfc", "bank", 95_000_00), rahul], "INR");
    expect(summary.totalAvailableMinor).toBe(95_000_00);
    expect(summary.rows.map((r) => r.account.id)).toEqual(["hdfc"]);
    expect(summary.archived).toEqual([]);
  });
});

describe("money left on a past date (Overview, account_balances_at)", () => {
  it("doesn't add what is owed to you", () => {
    const accounts = [
      { id: "hdfc", kind: "bank", currency: "INR" },
      { id: "rahul", kind: "lent", currency: "INR" },
    ];
    expect(moneyLeftFromBalances([{ accountId: "hdfc", balanceMinor: 95_000_00 }, { accountId: "rahul", balanceMinor: 5_000_00 }], accounts, "INR")).toBe(
      95_000_00,
    );
  });
});

describe("Safe to spend", () => {
  it("counts only money accounts: a lent account doesn't raise money left", () => {
    const account = (id: string, kind: SafeToSpendAccount["kind"], rupees: number): SafeToSpendAccount => ({
      id,
      name: id,
      kind,
      currency: "INR",
      archived: false,
      startOfTodayMinor: rupees * 100,
    });
    const base = {
      now: new Date("2026-11-29T06:30:00Z"),
      timeZone: "Asia/Kolkata",
      currency: "INR",
      incomes: [],
      bills: [],
      goals: [],
      spentTodayMinor: 0,
    };
    const without = safeToSpend({ ...base, accounts: [account("hdfc", "bank", 95_000)] });
    const withLent = safeToSpend({ ...base, accounts: [account("hdfc", "bank", 95_000), account("rahul", lent, 5_000)] });
    expect(withLent.moneyLeftMinor).toBe(95_000_00);
    expect(withLent).toEqual(without);
  });
});

describe("net worth", () => {
  it("never counts a lent account as money available or as something owed", () => {
    const acct = (id: string, kind: NetWorthAccount["kind"], balanceMinor: number): NetWorthAccount => ({
      id,
      kind,
      name: id,
      currency: "INR",
      balanceMinor,
      archived: false,
    });
    const r = netWorth({
      currency: "INR",
      today: "2026-11-29",
      accounts: { accounts: [acct("hdfc", "bank", 95_000_00), acct("rahul", lent, 5_000_00)], pendingCapitalised: [] },
      investments: { holdings: [], deposits: [] },
      statutory: [],
    });
    expect(r.lines.find((l) => l.key === "available")?.amountMinor).toBe(95_000_00);
    expect(r.lines.filter((l) => l.side === "liability")).toEqual([]);
    // "Owed to you" is added with the web PR; until then nothing else picks the lent account up.
    expect(r.totalMinor).toBe(95_000_00);
  });
});
