import type { Lending } from "@fin-creador/api";
import { describe, expect, it } from "vitest";
import { lentFromLine, lentTag, receiptLine, removeBlockedText, writtenOffLine } from "./lent-text";

const TODAY = "2026-11-29";
const lending = (over: Partial<Lending> = {}): Lending => ({
  id: "l1",
  accountId: "a-lent",
  person: "Rahul",
  note: null,
  currency: "INR",
  lentMinor: 5_000_00,
  lentOn: "2026-11-09",
  fromAccountId: "a-hdfc",
  fromAccountName: "HDFC Bank",
  expectedOn: null,
  receivedMinor: 0,
  writtenOffMinor: 0,
  writtenOffOn: null,
  writeOffEventId: null,
  owedMinor: 5_000_00,
  status: "open",
  receipts: [],
  ...over,
});

describe("Money lent text (phone)", () => {
  it("tags a lending as the web does", () => {
    expect(lentTag(lending(), TODAY)).toBeNull();
    expect(lentTag(lending({ expectedOn: "2026-11-28" }), TODAY)).toEqual({ label: "Overdue", tone: "danger" });
    expect(lentTag(lending({ expectedOn: TODAY }), TODAY)).toEqual({ label: "Due today", tone: "neutral" });
    expect(lentTag(lending({ expectedOn: "2026-11-30" }), TODAY)).toEqual({ label: "Due soon", tone: "neutral" });
    expect(lentTag(lending({ expectedOn: "2026-12-06" }), TODAY)).toEqual({ label: "Due soon", tone: "neutral" });
    expect(lentTag(lending({ expectedOn: "2026-12-07" }), TODAY)).toBeNull();
    expect(lentTag(lending({ status: "settled", owedMinor: 0 }), TODAY)).toEqual({ label: "Settled", tone: "positive" });
    expect(lentTag(lending({ status: "written_off", expectedOn: "2026-11-01" }), TODAY)).toEqual({ label: "Won't get back", tone: "neutral" });
  });

  it("says where the money came from and went", () => {
    expect(lentFromLine(lending())).toBe("Lent ₹5,000 from HDFC Bank on 9 Nov 2026.");
    expect(receiptLine({ eventId: "e", accountId: "a", accountName: "Cash", receivedOn: "2026-11-12", amountMinor: 2_000_00 }, "INR")).toBe("₹2,000 · 12 Nov 2026 into Cash");
  });

  it("explains a write-off and when Remove is not offered", () => {
    const off = lending({ status: "written_off", writtenOffMinor: 3_000_00, writtenOffOn: "2026-11-20", owedMinor: 0 });
    expect(writtenOffLine(off)).toBe("Marked “won't get it back” on 20 Nov 2026: ₹3,000 counted as spending.");
    expect(removeBlockedText(lending())).toBeNull();
    expect(removeBlockedText(off)).toBe("To remove it, undo “won't get it back” and remove the money received first");
    const back = lending({ receipts: [{ eventId: "e", accountId: "a", accountName: "Cash", receivedOn: "2026-11-12", amountMinor: 1_00 }] });
    expect(removeBlockedText(back)).toBe("To remove it, remove the money received first");
  });
});
