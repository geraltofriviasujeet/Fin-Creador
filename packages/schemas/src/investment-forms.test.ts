import { describe, expect, it } from "vitest";
import { UNITS_OR_NAV, holdingFormSchema } from "./investment-forms";

const KEY = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const INSTRUMENT = "0b9c8d7e-6f5a-4b3c-9d2e-1f0a9b8c7d6e";
const HOLDING = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const today = "2026-10-26";
const schema = holdingFormSchema({ today });

const errors = (result: ReturnType<typeof schema.safeParse>) =>
  result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message]));

const add = { instrumentId: INSTRUMENT, units: "12.5", buyPrice: "1,250.5", buyDate: today, idempotencyKey: KEY };

describe("holdingFormSchema", () => {
  it("parses a new record into scaled integers", () => {
    expect(schema.parse(add)).toEqual({
      holdingId: null,
      instrumentId: INSTRUMENT,
      unitsScaled: 125_000,
      buyPriceScaled: 12_505_000,
      buyDate: today,
      idempotencyKey: KEY,
    });
  });

  it("edits a record without changing its instrument", () => {
    expect(schema.parse({ holdingId: HOLDING, instrumentId: INSTRUMENT, units: "0.0001", buyPrice: "0", buyDate: "2024-02-29" })).toEqual({
      holdingId: HOLDING,
      instrumentId: null,
      unitsScaled: 1,
      buyPriceScaled: 0,
      buyDate: "2024-02-29",
      idempotencyKey: null,
    });
  });

  it("needs an instrument from the search and a request key when adding", () => {
    expect(errors(schema.safeParse({ ...add, instrumentId: "" }))).toEqual({ instrumentId: "Choose a fund or share from the search" });
    expect(errors(schema.safeParse({ ...add, instrumentId: "HDFC" }))).toEqual({ instrumentId: "Choose a fund or share from the search" });
    expect(errors(schema.safeParse({ ...add, idempotencyKey: undefined }))).toEqual({ idempotencyKey: "Please reopen the form and try again" });
  });

  it("needs units above 0 with at most 4 decimals", () => {
    expect(errors(schema.safeParse({ ...add, units: "" }))).toEqual({ units: "Enter the number of units" });
    expect(errors(schema.safeParse({ ...add, units: "0" }))).toEqual({ units: "Units must be more than zero" });
    expect(errors(schema.safeParse({ ...add, units: "-3" }))).toEqual({ units: "Enter a number, e.g. 12.5" });
    expect(errors(schema.safeParse({ ...add, units: "1.23456" }))).toEqual({ units: "Use at most 4 decimal places" });
    expect(errors(schema.safeParse({ ...add, units: "1000000001" }))).toEqual({ units: "That's too many units" });
  });

  it("checks the buy price and the invested cap (10^13 paise)", () => {
    expect(errors(schema.safeParse({ ...add, buyPrice: "" }))).toEqual({ buyPrice: "Enter the buy price per unit" });
    expect(errors(schema.safeParse({ ...add, buyPrice: "12.34567" }))).toEqual({ buyPrice: "Use at most 4 decimal places" });
    expect(schema.safeParse({ ...add, units: "1000000000", buyPrice: "100" }).success).toBe(true);
    expect(errors(schema.safeParse({ ...add, units: "1000000000", buyPrice: "100.0001" }))).toEqual({
      buyPrice: "Units × buy price is too large",
    });
  });

  it("refuses a buy date in the future in the person's time zone", () => {
    expect(errors(schema.safeParse({ ...add, buyDate: "2026-10-27" }))).toEqual({ buyDate: "The buy date can't be in the future" });
    expect(errors(schema.safeParse({ ...add, buyDate: "2026-02-30" }))).toEqual({ buyDate: "Enter a valid date" });
    expect(errors(schema.safeParse({ ...add, buyDate: "" }))).toEqual({ buyDate: "Enter a valid date" });
  });
});

describe("holdingFormSchema: a fund bought by amount (14.8b)", () => {
  const schema = holdingFormSchema({ today: "2026-12-08" });
  const base = {
    holdingId: "",
    instrumentId: "8c3a5f8e-2b1d-4a6e-9f0c-1d2e3f4a5b6c",
    idempotencyKey: "0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e",
    buyDate: "2026-12-05",
    entry: "amount",
    amount: "5,000",
  };

  it("amount and NAV: the units are amount ÷ NAV", () => {
    const r = schema.safeParse({ ...base, units: "", buyPrice: "52.3456" });
    expect(r.success && r.data).toMatchObject({ unitsScaled: 955_190, buyPriceScaled: 523_456 });
  });

  it("amount and units: the price per unit is amount ÷ units", () => {
    const r = schema.safeParse({ ...base, units: "95.519", buyPrice: "" });
    expect(r.success && r.data).toMatchObject({ unitsScaled: 955_190, buyPriceScaled: 523_456 });
  });

  it("asks for the units or the NAV when only the amount is given", () => {
    const r = schema.safeParse({ ...base, units: "", buyPrice: "" });
    expect(r.success).toBe(false);
    expect(!r.success && r.error.issues[0]).toMatchObject({ path: ["units"], message: UNITS_OR_NAV });
  });

  it("needs an amount above zero, and a NAV above zero", () => {
    expect(schema.safeParse({ ...base, amount: "", units: "1", buyPrice: "" }).success).toBe(false);
    expect(schema.safeParse({ ...base, amount: "0", units: "1", buyPrice: "" }).success).toBe(false);
    expect(schema.safeParse({ ...base, units: "", buyPrice: "0" }).success).toBe(false);
  });

  it("without entry, units and price per unit as before", () => {
    const r = schema.safeParse({ ...base, entry: undefined, amount: undefined, units: "10", buyPrice: "100" });
    expect(r.success && r.data).toMatchObject({ unitsScaled: 100_000, buyPriceScaled: 1_000_000 });
  });
});
