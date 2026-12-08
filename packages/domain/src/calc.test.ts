import { describe, expect, it } from "vitest";
import { CalcError, type Exact, calcOperands, decimalExact, evaluateExpression, exact, exactToDecimal, minorExact, roundExact, runway } from "./calc";

const noNames = (name: string): Exact => {
  throw new CalcError(`Unknown ${name}`);
};
const value = (source: string, resolve: (name: string) => Exact = noNames) => exactToDecimal(evaluateExpression(source, resolve), 6);

describe("evaluateExpression (exact, no eval)", () => {
  it.each([
    ["1 + 2 * 3", "7"],
    ["(1 + 2) * 3", "9"],
    ["10 - 4 - 3", "3"],
    ["100 / 8 / 5", "2.5"],
    ["7 × 6 ÷ 3", "14"],
    ["5 − 8", "-3"],
    ["-(2 + 3) * 2", "-10"],
    ["18% * 2,00,000", "36000"],
    ["50%%", "0.005"],
    ["₹3,06,891 / ₹350", "876.831429"],
    ["Rs. 1,500 * 12", "18000"],
    ["INR 2500 * 12", "30000"],
    ["2 lakh / 4", "50000"],
    ["1.5 crore - 50 lakh", "10000000"],
    ["0.1 + 0.2", "0.3"],
  ])("%s = %s", (source, expected) => {
    expect(value(source)).toBe(expected);
  });

  it("resolves named operands through the caller", () => {
    const names = (n: string) => (n === "fig:total_available" ? minorExact(30_689_100, 2) : noNames(n));
    expect(value("{fig:total_available} / 350", names)).toBe("876.831429");
    expect(() => value("{fig:unknown} * 2", names)).toThrow(CalcError);
  });

  it.each([
    "",
    "2 +",
    "(2 + 3",
    "2 + 3)",
    "2 ** 3",
    "Math.max(1, 2)",
    "process.exit()",
    "1; 2",
    "2 ^ 3",
    "10 / 0",
    "10 / (5 - 5)",
    "1,2,3 + 4",
    "x".repeat(201),
  ])("refuses %j", (source) => {
    expect(() => value(source)).toThrow(CalcError);
  });

  it("refuses too many brackets and too many numbers", () => {
    expect(() => value(`${"(".repeat(20)}1${")".repeat(20)}`)).toThrow(CalcError);
    expect(() => value(Array.from({ length: 21 }, () => "1").join(" + "))).toThrow(CalcError);
  });

  it("lists the operands as written, for checking where each came from", () => {
    expect(calcOperands("({fig:spent} / ₹95,000) * 100 + 2 lakh")).toEqual([
      { kind: "name", name: "fig:spent" },
      { kind: "number", written: "95,000", value: "95000" },
      { kind: "number", written: "100", value: "100" },
      { kind: "number", written: "2 lakh", value: "200000" },
    ]);
  });
});

describe("rounding", () => {
  it("rounds a half away from zero, or down and up as asked", () => {
    expect(roundExact(decimalExact("2.5"), 0)).toBe(3n);
    expect(roundExact(decimalExact("-2.5"), 0)).toBe(-3n);
    expect(roundExact(decimalExact("2.49"), 0)).toBe(2n);
    expect(roundExact(decimalExact("2.9"), 0, "down")).toBe(2n);
    expect(roundExact(decimalExact("2.1"), 0, "up")).toBe(3n);
    expect(roundExact(decimalExact("-2.9"), 0, "down")).toBe(-2n);
    expect(exactToDecimal(exact(1n, 3n), 2)).toBe("0.33");
    expect(exactToDecimal(exact(-1n, 200n), 2)).toBe("-0.01");
    expect(exactToDecimal(exact(-1n, 1000n), 2)).toBe("0");
  });
});

describe("runway", () => {
  const balance = minorExact(30_689_100, 2); // ₹3,06,891

  it("₹3,06,891 at ₹350 a day lasts 876 days, 2 years 4 months", () => {
    const r = runway(balance, exact(350n), "day");
    expect(r).toMatchObject({ days: 876n, years: 2n, months: 4n });
  });

  it("takes spending a week or a month", () => {
    expect(runway(balance, exact(2450n), "week")).toMatchObject({ days: 876n });
    // ₹10,000 a month: 30.6891 months, 934 days.
    expect(runway(balance, exact(10_000n), "month")).toMatchObject({ days: 934n, years: 2n, months: 6n });
  });

  it("an empty or overdrawn balance lasts 0 days; spending must be above zero", () => {
    expect(runway(exact(0n), exact(350n), "day")).toMatchObject({ days: 0n, years: 0n, months: 0n });
    expect(runway(exact(-500n), exact(350n), "day")).toMatchObject({ days: 0n });
    expect(() => runway(balance, exact(0n), "day")).toThrow(CalcError);
  });

  it("less than a day is 0 days", () => {
    expect(runway(exact(100n), exact(350n), "day")).toMatchObject({ days: 0n, months: 0n });
  });
});
