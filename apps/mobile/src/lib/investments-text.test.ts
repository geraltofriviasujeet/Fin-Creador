import type { HoldingGroup, HoldingItem, Instrument } from "@fin-creador/api";
import { formatPriceScaled } from "@fin-creador/domain";
import { describe, expect, it } from "vitest";
import { archivedFor, daysLeftText, groupBadges, holdingSections, percentText, priceLine, profitText, recordName, valueHeadline } from "./investments-text";

const instrument = (over: Partial<Instrument> = {}): Instrument => ({
  id: "i1", source: "bse", sourceCode: "990001", kind: "share", isin: null, symbol: null, name: "Lotus", lastPriceScaled: 12_505_000, priceDate: "2026-11-28", ...over,
});
const group = (kind: Instrument["kind"], name: string) => ({ instrument: instrument({ kind, name, source: kind === "fund" ? "amfi" : "bse" }) }) as HoldingGroup;
const item = (kind: Instrument["kind"]) => ({ instrument: instrument({ kind }) }) as HoldingItem;

describe("investments text", () => {
  it("writes percentages without Intl, as the web's two-decimal percent", () => {
    expect(percentText(1429)).toBe("14.29%");
    expect(percentText(1430, { signed: true })).toBe("+14.3%");
    expect(percentText(-50, { signed: true })).toBe("-0.5%");
    expect(percentText(1000)).toBe("10%");
    expect(percentText(0, { signed: true })).toBe("0%");
  });

  it("says profit or loss in words as well as with a sign", () => {
    expect(profitText(5_000_00, 1429)).toEqual({ text: "+₹5,000 (+14.29%)", word: "Profit", tone: "up" });
    expect(profitText(-1_250_50, -312)).toEqual({ text: "-₹1,250.50 (-3.12%)", word: "Loss", tone: "down" });
    expect(profitText(0, null)).toEqual({ text: "₹0", word: "No profit or loss", tone: "flat" });
  });

  it("always shows a price with its date, never as live", () => {
    expect(priceLine(instrument(), formatPriceScaled)).toBe("BSE close ₹1,250.50 on 28 Nov 2026");
    expect(priceLine(instrument({ source: "amfi", lastPriceScaled: 287_924 }), formatPriceScaled)).toBe("NAV ₹28.7924 on 28 Nov 2026");
    expect(groupBadges({ priceAge: "old", identifierChanged: false, instrument: instrument() })).toEqual([{ label: "Old price · 28 Nov 2026", tone: "caution" }]);
    expect(groupBadges({ priceAge: "stale", identifierChanged: true, instrument: instrument() }).map((b) => b.label)).toEqual([
      "Stale, over 30 days · 28 Nov 2026",
      "Identifier changed, check your units",
    ]);
    expect(groupBadges({ priceAge: "fresh", identifierChanged: false, instrument: instrument() })).toEqual([]);
  });

  it("groups holdings by type: All in the order shares, mutual funds, ETFs; one tab only its own", () => {
    const view = { groups: [group("etf", "Bees"), group("share", "Lotus"), group("fund", "Flexi")] };
    expect(holdingSections(view, "all").map((s) => [s.category, s.groups.map((g) => g.instrument.name)])).toEqual([
      ["shares", ["Lotus"]],
      ["funds", ["Flexi"]],
      ["etfs", ["Bees"]],
    ]);
    expect(holdingSections(view, "funds").map((s) => s.category)).toEqual(["funds"]);
    expect(holdingSections(view, "fds")).toEqual([]);
    expect(holdingSections({ groups: [group("share", "Lotus")] }, "etfs")).toEqual([]);
  });

  it("shows a tab's own archived records", () => {
    const view = { archived: [item("share"), item("fund")], archivedDeposits: [{ id: "d" }] as never[] };
    expect(archivedFor(view, "all")).toMatchObject({ holdings: { length: 2 }, deposits: { length: 1 } });
    expect(archivedFor(view, "shares")).toMatchObject({ holdings: { length: 1 }, deposits: { length: 0 } });
    expect(archivedFor(view, "fds")).toMatchObject({ holdings: { length: 0 }, deposits: { length: 1 } });
  });

  it("names records and days left", () => {
    expect(recordName({ unitsScaled: 125_000, buyDate: "2026-01-15" })).toBe("12.5 units bought 15 Jan 2026");
    expect(recordName({ unitsScaled: 10_000, buyDate: "2026-01-15" })).toBe("1 unit bought 15 Jan 2026");
    expect(daysLeftText({ figures: { matured: false, daysLeft: 1 } as never })).toBe("1 day left");
    expect(daysLeftText({ figures: { matured: true, daysLeft: 0 } as never })).toBe("Matured");
  });

  it("rounds value headlines to the nearest rupee", () => {
    expect(valueHeadline(13_338_950)).toBe("₹1,33,390");
    expect(valueHeadline(13_338_949)).toBe("₹1,33,389");
    expect(valueHeadline(0)).toBe("₹0");
    expect(valueHeadline(-150)).toBe("-₹2");
  });
});
