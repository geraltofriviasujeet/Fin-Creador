import { describe, expect, it } from "vitest";
import { checkLabel, groupDigits, lookupsText, periodTag, problemFor, romaFollowUps, splitVerdict, webPrice, webTotal } from "./roma-text";

describe("roma text", () => {
  it("leads with the first sentence, never cutting inside an amount", () => {
    expect(splitVerdict({ answer: "You spent ₹1,634.50 from 2026-11-01 to 2026-11-29, across 2 expenses. Groceries were the most." })).toEqual({
      verdict: "You spent ₹1,634.50 from 2026-11-01 to 2026-11-29, across 2 expenses.",
      rest: "Groceries were the most.",
    });
    expect(splitVerdict({ answer: "One line only" })).toEqual({ verdict: "One line only", rest: "" });
    expect(splitVerdict({ answer: "First line\nSecond line" })).toEqual({ verdict: "First line", rest: "Second line" });
  });

  it("leaves the verdict to a check card when there is one", () => {
    const checks = [{ goal: "Goa", verdict: "On track", assumptions: [] }];
    expect(splitVerdict({ answer: "Details.", checks })).toEqual({ verdict: "", rest: "Details." });
  });

  it("suggests what hasn't been asked yet, at most three", () => {
    expect(romaFollowUps([])).toEqual(["What did I spend this month?", "What did I spend last month?", "Find my entries this month"]);
    expect(romaFollowUps(["what did I spend  this month"])).toEqual(["What did I spend last month?", "Find my entries this month"]);
  });

  it("writes a period without Intl", () => {
    expect(periodTag({ from: "2026-11-01", to: "2026-11-29" })).toBe("1 Nov to 29 Nov 2026");
    expect(periodTag({ from: "2026-11-29", to: "2026-11-29" })).toBe("29 Nov 2026");
    expect(periodTag({ from: "2025-12-01", to: "2026-01-31" })).toBe("1 Dec 2025 to 31 Jan 2026");
  });

  it("hides the lookups line when the server has lookups off", () => {
    expect(lookupsText({ outcome: "disabled", credits: 0, limitedBy: null })).toBeNull();
    expect(lookupsText(null)).toBeNull();
    expect(lookupsText({ outcome: "ok", credits: 12, limitedBy: null })).toBe("12 web lookups left this month");
    expect(lookupsText({ outcome: "ok", credits: 1, limitedBy: "day" })).toBe("1 web lookup left today");
    expect(lookupsText({ outcome: "daily_limit", credits: 0, limitedBy: "day" })).toBe("No web lookups left today");
    expect(lookupsText({ outcome: "monthly_cap", credits: 0, limitedBy: "month" })).toBe("No web lookups left this month");
  });

  it("says every failure in words and keeps the question", () => {
    expect(problemFor({ kind: "refused", code: "daily_limit", message: "m" })).toEqual({ tone: "error", message: "m" });
    expect(problemFor({ kind: "refused", code: "unverified", message: "m" }).tone).toBe("info");
    expect(problemFor({ kind: "signed_out" }).signIn).toBe(true);
    for (const kind of ["timeout", "offline", "server"] as const) expect(problemFor({ kind }).message).toMatch(/question is still here/);
  });

  it("writes web prices as the web does, without Intl", () => {
    expect(groupDigits("1234567.5", "INR")).toBe("12,34,567.5");
    expect(groupDigits("1234567", "GBP")).toBe("1,234,567");
    expect(groupDigits("999", "INR")).toBe("999");
    expect(webPrice({ amount: "3413", scale: "none", currency: "INR", per: "person", bound: "from" })).toBe("from INR 3,413 a person");
    expect(webPrice({ amount: "7.4", scale: "lakh", currency: "INR", per: "total" })).toBe("INR 7.4 Lakh");
    expect(webTotal({ currency: "INR", low: "10000", high: "12000" })).toBe("INR 10,000 to 12,000");
    expect(webTotal({ currency: "INR", low: "10000", high: "12000", bound: "at_least" })).toBe("at least INR 10,000");
  });

  it("labels check cards as the web does", () => {
    expect(checkLabel({ goal: "Car" })).toBe("Goal check · Car");
    expect(checkLabel({ kind: "trip", goal: "Goa", web: {} })).toBe("Trip check · Goa · From your records");
  });
});
