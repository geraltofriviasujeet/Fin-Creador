// Investments (Sprint 7): a holdings tracker, not a ledger. A record is an instrument, units,
// a buy price per unit and a buy date; several records per instrument are allowed.
//
// Units and prices are scaled integers with 4 decimals (12.3456 units = 123456). Amounts are
// computed exactly with BigInt in 10^-8 rupees (units × price) and rounded once, half away
// from zero, to minor units (paise), the same rule as divRoundHalfAway. INR only.
//
//   invested = units × buy price
//   value    = units × latest price
//   profit   = value − invested            (rounded once from the exact difference)
//   profit % = profit / invested in basis points (null when invested is 0)
//
// Totals (per instrument and for the portfolio) sum the exact amounts and round once, so a
// total can differ by a few paise from the sum of the rounded rows. A latest price that is
// missing or 0 means "no price": the record keeps its invested amount but gets no value or
// profit and stays out of value and profit totals. Valuation happens here only, not in SQL.
import { currencySymbol, groupWholeDigits } from "./currency";
import { addDays, type IsoDate } from "./dates";
import { DEFAULT_LOCALE, minorUnitsToDecimalString } from "./format";
import { divRoundHalfAway } from "./goals";
import { PRICE_SCALE } from "./market-files";
import { MAX_AMOUNT_MINOR } from "./money";

export const UNIT_SCALE = 4;

/** Largest stored units (10^9 units) and price per unit (₹10^9); matches the database. */
export const MAX_UNITS_SCALED = 10_000_000_000_000;
export const MAX_PRICE_SCALED = 10_000_000_000_000;
/** The price shown gets an "Old price" badge once it is more than this many days old. */
export const OLD_PRICE_AFTER_DAYS = 7;
/** Instruments are offered in search while their price is at most this many days old. */
export const SEARCHABLE_PRICE_DAYS = 30;

const INR_MINOR_DIGITS = 2;
/** Exact amount (10^-8 rupees) per minor unit. */
const AMOUNT_DIVISOR = 10n ** BigInt(UNIT_SCALE + PRICE_SCALE - INR_MINOR_DIGITS);

export interface HoldingRecord {
  instrumentId: string;
  unitsScaled: number;
  buyPriceScaled: number;
}

export interface HoldingFigures {
  investedMinor: number;
  /** Null when the instrument has no price. */
  valueMinor: number | null;
  profitMinor: number | null;
  /** Profit as a share of invested, in basis points; null without a price or when invested is 0. */
  profitBps: number | null;
}

function checkScaled(value: number, name: string, { min, max }: { min: number; max: number }): bigint {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}`);
  }
  return BigInt(value);
}

function toSafe(value: bigint): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new RangeError("Amount is too large to be exact");
  return n;
}

/** A usable latest price as BigInt, or null for missing / 0. */
function latestPrice(priceScaled: number | null): bigint | null {
  if (priceScaled === null || priceScaled === 0) return null;
  return checkScaled(priceScaled, "Latest price", { min: 1, max: MAX_PRICE_SCALED });
}

interface Exact {
  invested: bigint;
  value: bigint | null;
}

function exactRecord(record: HoldingRecord, price: bigint | null): Exact {
  const units = checkScaled(record.unitsScaled, "Units", { min: 1, max: MAX_UNITS_SCALED });
  const buy = checkScaled(record.buyPriceScaled, "Buy price", { min: 0, max: MAX_PRICE_SCALED });
  return { invested: units * buy, value: price === null ? null : units * price };
}

function figuresFromExact(invested: bigint, value: bigint | null): HoldingFigures {
  const investedMinor = toSafe(divRoundHalfAway(invested, AMOUNT_DIVISOR));
  if (value === null) return { investedMinor, valueMinor: null, profitMinor: null, profitBps: null };
  const profit = value - invested;
  return {
    investedMinor,
    valueMinor: toSafe(divRoundHalfAway(value, AMOUNT_DIVISOR)),
    profitMinor: toSafe(divRoundHalfAway(profit, AMOUNT_DIVISOR)),
    profitBps: invested === 0n ? null : toSafe(divRoundHalfAway(profit * 10_000n, invested)),
  };
}

/** Invested, value and profit of one record at the instrument's latest price. */
export function holdingFigures(record: HoldingRecord, latestPriceScaled: number | null): HoldingFigures {
  const exact = exactRecord(record, latestPrice(latestPriceScaled));
  return figuresFromExact(exact.invested, exact.value);
}

/**
 * A sale (14.8b): units sold at a price (or NAV) per unit on a date. Held units are the
 * purchases' less the sales'; the database never lets more be sold than was bought by then.
 */
export interface SaleRecord {
  instrumentId: string;
  unitsScaled: number;
  priceScaled: number;
  soldOn: IsoDate;
}

export interface InstrumentGroup<R extends HoldingRecord = HoldingRecord> {
  instrumentId: string;
  records: R[];
  /** Units held: bought less sold (0 once everything is sold). */
  totalUnitsScaled: number;
  /**
   * Σ(units × buy price) / Σ units at 4 decimals, rounded half away from zero. With sales, the
   * moving average: a sale keeps it, a later buy averages in (see groupHoldings).
   */
  averageBuyPriceScaled: number;
  /** Of the units held, at the average cost. */
  figures: HoldingFigures;
  /** Realised gain or loss on sales: Σ (sale price − average cost then) × units sold. 0 with no sales. */
  realisedMinor: number;
  /** Exact amounts (10^-8 rupees), for totals rounded once. */
  exact: { invested: bigint; value: bigint | null; realised: bigint };
}

const byDate = <T>(date: (item: T) => string) => (a: T, b: T) => (date(a) < date(b) ? -1 : date(a) > date(b) ? 1 : 0);

/**
 * Groups records by instrument (first-seen order) with exact totals rounded once.
 *
 * With sales (14.8b), an instrument's purchases and sales are taken in date order (buys before
 * sells on the same day; otherwise in the order given) at a moving average cost: a buy adds
 * its units and cost; a sale takes units out at the average cost then (rounded to 4 decimals,
 * as shown), so the units left keep that same average, and adds (sale price − average) × units
 * to the realised gain or loss. An instrument with no sales is grouped exactly as before.
 * Records need `buyDate` when their instrument has sales.
 */
export function groupHoldings<R extends HoldingRecord & { buyDate?: IsoDate }>(
  records: readonly R[],
  priceOf: (instrumentId: string) => number | null,
  sales: readonly SaleRecord[] = [],
): InstrumentGroup<R>[] {
  const groups = new Map<string, { records: R[]; units: bigint; invested: bigint; value: bigint | null }>();
  for (const record of records) {
    const price = latestPrice(priceOf(record.instrumentId));
    const exact = exactRecord(record, price);
    const group = groups.get(record.instrumentId) ?? { records: [], units: 0n, invested: 0n, value: price === null ? null : 0n };
    group.records.push(record);
    group.units += BigInt(record.unitsScaled);
    group.invested += exact.invested;
    group.value = group.value === null || exact.value === null ? null : group.value + exact.value;
    groups.set(record.instrumentId, group);
  }
  return [...groups].map(([instrumentId, g]) => {
    const sold = sales.filter((s) => s.instrumentId === instrumentId);
    if (sold.length === 0) {
      return {
        instrumentId,
        records: g.records,
        totalUnitsScaled: toSafe(g.units),
        averageBuyPriceScaled: toSafe(divRoundHalfAway(g.invested, g.units)),
        figures: figuresFromExact(g.invested, g.value),
        realisedMinor: 0,
        exact: { invested: g.invested, value: g.value, realised: 0n },
      };
    }
    const position = movingAverage(g.records, sold);
    const price = latestPrice(priceOf(instrumentId));
    const value = price === null ? null : position.units * price;
    return {
      instrumentId,
      records: g.records,
      totalUnitsScaled: toSafe(position.units),
      averageBuyPriceScaled: toSafe(position.average),
      figures: figuresFromExact(position.cost, value),
      realisedMinor: toSafe(divRoundHalfAway(position.realised, AMOUNT_DIVISOR)),
      exact: { invested: position.cost, value, realised: position.realised },
    };
  });
}

function movingAverage(records: readonly (HoldingRecord & { buyDate?: IsoDate })[], sales: readonly SaleRecord[]) {
  const buys = [...records].sort(byDate((r) => r.buyDate ?? ""));
  const sells = [...sales].sort(byDate((s) => s.soldOn));
  let units = 0n;
  let cost = 0n;
  let average = 0n;
  let realised = 0n;
  let b = 0;
  for (const sale of sells) {
    for (; b < buys.length && (buys[b]!.buyDate ?? "") <= sale.soldOn; b++) {
      units += BigInt(buys[b]!.unitsScaled);
      cost += exactRecord(buys[b]!, null).invested;
    }
    if (units === 0n) continue;
    average = divRoundHalfAway(cost, units);
    const out = BigInt(checkScaled(sale.unitsScaled, "Units sold", { min: 1, max: MAX_UNITS_SCALED }));
    const taken = out < units ? out : units;
    realised += taken * (BigInt(checkScaled(sale.priceScaled, "Sale price", { min: 0, max: MAX_PRICE_SCALED })) - average);
    units -= taken;
    cost = units * average;
  }
  for (; b < buys.length; b++) {
    units += BigInt(buys[b]!.unitsScaled);
    cost += exactRecord(buys[b]!, null).invested;
  }
  if (units > 0n) average = divRoundHalfAway(cost, units);
  return { units, cost, average, realised };
}

/**
 * Portfolio totals from groups (14.8b: the units held after sales), summing the exact amounts
 * and rounding once. With no sales it equals portfolioTotals of the same records.
 */
export function groupsTotals(groups: readonly InstrumentGroup[]): PortfolioTotals {
  let invested = 0n;
  let pricedInvested = 0n;
  let value = 0n;
  let pricedCount = 0;
  let count = 0;
  for (const g of groups) {
    invested += g.exact.invested;
    count += g.records.length;
    if (g.exact.value === null) continue;
    pricedCount += g.records.length;
    pricedInvested += g.exact.invested;
    value += g.exact.value;
  }
  const priced = figuresFromExact(pricedInvested, value);
  return {
    investedMinor: toSafe(divRoundHalfAway(invested, AMOUNT_DIVISOR)),
    pricedInvestedMinor: priced.investedMinor,
    valueMinor: priced.valueMinor ?? 0,
    profitMinor: priced.profitMinor ?? 0,
    profitBps: priced.profitBps,
    pricedCount,
    unpricedCount: count - pricedCount,
  };
}

/** Total realised gain or loss of the groups, rounded once. */
export function realisedTotalMinor(groups: readonly InstrumentGroup[]): number {
  return toSafe(divRoundHalfAway(groups.reduce((sum, g) => sum + g.exact.realised, 0n), AMOUNT_DIVISOR));
}

/**
 * Units still held from some of one instrument's purchases (14.8c: an SIP's own instalments),
 * after that instrument's sales. Purchases and sales are taken in groupHoldings' order; at a
 * moving average cost a sale takes from every unit held then alike, so the chosen purchases
 * keep (held − sold) / held of their units, rounded half away to 4 decimals at each sale.
 */
export function unitsHeldFrom<R extends HoldingRecord & { buyDate?: IsoDate }>(
  records: readonly R[],
  sales: readonly SaleRecord[],
  chosen: (record: R) => boolean,
): number {
  const buys = [...records].sort(byDate((r) => r.buyDate ?? ""));
  const sells = [...sales].sort(byDate((s) => s.soldOn));
  let units = 0n;
  let mine = 0n;
  let b = 0;
  const buyUpTo = (date: string | null) => {
    for (; b < buys.length && (date === null || (buys[b]!.buyDate ?? "") <= date); b++) {
      const u = BigInt(buys[b]!.unitsScaled);
      units += u;
      if (chosen(buys[b]!)) mine += u;
    }
  };
  for (const sale of sells) {
    buyUpTo(sale.soldOn);
    if (units === 0n) continue;
    const out = BigInt(sale.unitsScaled);
    const left = out < units ? units - out : 0n;
    mine = left === 0n ? 0n : divRoundHalfAway(mine * left, units);
    units = left;
  }
  buyUpTo(null);
  return toSafe(mine);
}

/** Realised gain or loss of selling units at a price from an average cost: (price − average) × units, rounded once. */
export function saleGainMinor(unitsScaled: number, priceScaled: number, averageScaled: number): number {
  return toSafe(divRoundHalfAway(BigInt(unitsScaled) * (BigInt(priceScaled) - BigInt(averageScaled)), AMOUNT_DIVISOR));
}

/** Money for units at a price, rounded half away from zero to paise (as the database does for a transfer). */
export function tradeAmountMinor(unitsScaled: number, priceScaled: number): number {
  return toSafe(divRoundHalfAway(BigInt(unitsScaled) * BigInt(priceScaled), AMOUNT_DIVISOR));
}

export interface PortfolioTotals {
  /** All records, priced or not. */
  investedMinor: number;
  /** Records with a price only: their invested, value and profit. */
  pricedInvestedMinor: number;
  valueMinor: number;
  profitMinor: number;
  profitBps: number | null;
  pricedCount: number;
  unpricedCount: number;
}

export function portfolioTotals(
  records: readonly HoldingRecord[],
  priceOf: (instrumentId: string) => number | null,
): PortfolioTotals {
  let invested = 0n;
  let pricedInvested = 0n;
  let value = 0n;
  let pricedCount = 0;
  for (const record of records) {
    const exact = exactRecord(record, latestPrice(priceOf(record.instrumentId)));
    invested += exact.invested;
    if (exact.value === null) continue;
    pricedCount += 1;
    pricedInvested += exact.invested;
    value += exact.value;
  }
  const priced = figuresFromExact(pricedInvested, value);
  return {
    investedMinor: toSafe(divRoundHalfAway(invested, AMOUNT_DIVISOR)),
    pricedInvestedMinor: priced.investedMinor,
    valueMinor: priced.valueMinor ?? 0,
    profitMinor: priced.profitMinor ?? 0,
    profitBps: priced.profitBps,
    pricedCount,
    unpricedCount: records.length - pricedCount,
  };
}

/** True once the price is more than OLD_PRICE_AFTER_DAYS days older than `today`. */
export function isOldPrice(priceDate: IsoDate, today: IsoDate): boolean {
  return addDays(priceDate, OLD_PRICE_AFTER_DAYS) < today;
}

/** The instrument's ISIN differs from the one saved with the record (skipped if either is null). */
export function identifierChanged(isinAtEntry: string | null, currentIsin: string | null): boolean {
  return isinAtEntry !== null && currentIsin !== null && isinAtEntry !== currentIsin;
}

// ---------------------------------------------------------------------------
// Input: units and prices typed by a person (no rounding: more than 4 decimals is an error)
// ---------------------------------------------------------------------------

export type ScaledInputError = "empty" | "invalid" | "too_many_decimals" | "zero" | "too_large";

export type ScaledInputResult = { ok: true; scaled: number } | { ok: false; error: ScaledInputError };

/** Units or a price per unit (both 4 decimals): "1,234.5678" -> 12345678. Commas, spaces and one leading ₹ are ignored; never negative. */
export function parseScaledInput(
  input: string,
  { max, allowZero = false }: { max: number; allowZero?: boolean },
): ScaledInputResult {
  const cleaned = input.replace(/[\s,]/g, "").replace(/^₹/, "");
  if (cleaned === "") return { ok: false, error: "empty" };
  const m = /^(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!m || ((m[1] ?? "") === "" && (m[2] ?? "") === "")) return { ok: false, error: "invalid" };
  const fraction = m[2] ?? "";
  if (fraction.length > UNIT_SCALE) return { ok: false, error: "too_many_decimals" };
  const scaled = BigInt(m[1] || "0") * 10n ** BigInt(UNIT_SCALE) + BigInt(fraction.padEnd(UNIT_SCALE, "0"));
  if (scaled > BigInt(max)) return { ok: false, error: "too_large" };
  if (scaled === 0n && !allowZero) return { ok: false, error: "zero" };
  return { ok: true, scaled: Number(scaled) };
}

/** Exact invested amount in minor units, or null if it is over MAX_AMOUNT_MINOR. */
export function investedMinorWithinLimit(unitsScaled: number, buyPriceScaled: number): number | null {
  const exact = BigInt(unitsScaled) * BigInt(buyPriceScaled);
  if (exact > BigInt(MAX_AMOUNT_MINOR) * AMOUNT_DIVISOR) return null;
  return toSafe(divRoundHalfAway(exact, AMOUNT_DIVISOR));
}

/**
 * Units an amount buys at a price or NAV (14.8b, a mutual fund bought by amount): amount ÷ NAV
 * at 4 decimals, rounded half away from zero. Null when the price is 0 or the result is out of range.
 */
export function unitsForAmount(amountMinor: number, priceScaled: number): number | null {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !Number.isSafeInteger(priceScaled) || priceScaled <= 0) return null;
  const units = divRoundHalfAway(BigInt(amountMinor) * AMOUNT_DIVISOR, BigInt(priceScaled));
  return units > 0n && units <= BigInt(MAX_UNITS_SCALED) ? Number(units) : null;
}

/**
 * The price per unit when an amount bought these units (14.8b): amount ÷ units at 4 decimals,
 * rounded half away from zero. Null when units are 0 or the result is out of range.
 */
export function priceForAmount(amountMinor: number, unitsScaled: number): number | null {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !Number.isSafeInteger(unitsScaled) || unitsScaled <= 0) return null;
  const price = divRoundHalfAway(BigInt(amountMinor) * AMOUNT_DIVISOR, BigInt(unitsScaled));
  return price <= BigInt(MAX_PRICE_SCALED) ? Number(price) : null;
}

/** After this many days the "Old price" badge reads "Stale, over 30 days". */
export const STALE_PRICE_AFTER_DAYS = 30;

export type PriceAge = "fresh" | "old" | "stale";

/**
 * How old the last price is: "old" after OLD_PRICE_AFTER_DAYS, "stale" after
 * STALE_PRICE_AFTER_DAYS. A holding is always valued at its last known price whatever its
 * age; the age only drives the badge shown with the price date.
 */
export function priceAge(priceDate: IsoDate, today: IsoDate): PriceAge {
  if (addDays(priceDate, STALE_PRICE_AFTER_DAYS) < today) return "stale";
  return isOldPrice(priceDate, today) ? "old" : "fresh";
}

// ---------------------------------------------------------------------------
// Display: scaled values as exact decimal strings, grouped without Intl (no floats)
// ---------------------------------------------------------------------------
// No Intl, so Hermes on iOS and Android shows exactly what the web shows. The output equals
// Intl.NumberFormat for en-IN (lakh grouping) and en-US (thousands); other locales get commas
// and a full stop too, not their own separators (no caller passes one).

/** 125000 → "12.5"; keeps at least `minDecimals` places (exact, from the integer). */
export function scaledToDecimalString(scaled: number, minDecimals = 0): string {
  const text = minorUnitsToDecimalString(scaled, UNIT_SCALE);
  const [whole, fraction = ""] = text.split(".");
  const kept = fraction.replace(/0+$/, "").padEnd(minDecimals, "0");
  return kept ? `${whole}.${kept}` : (whole ?? "0");
}

/** "-1234.5" → { sign: "-", text: "1,234.5" } with the locale's whole-number grouping. */
function groupDecimal(decimal: string, locale: string): { sign: string; text: string } {
  const negative = decimal.startsWith("-");
  const [whole = "0", fraction] = (negative ? decimal.slice(1) : decimal).split(".");
  const grouped = groupWholeDigits(whole, locale);
  return { sign: negative ? "-" : "", text: fraction ? `${grouped}.${fraction}` : grouped };
}

/** Units for display: 1234.5 units → "1,234.5" (up to 4 decimals, Indian grouping by default). */
export function formatUnits(unitsScaled: number, locale = DEFAULT_LOCALE): string {
  const { sign, text } = groupDecimal(scaledToDecimalString(unitsScaled), locale);
  return `${sign}${text}`;
}

/** A price per unit in rupees: 12505000 → "₹1,250.50", 287924 → "₹28.7924" (2 to 4 decimals). */
export function formatPriceScaled(priceScaled: number, locale = DEFAULT_LOCALE): string {
  const { sign, text } = groupDecimal(scaledToDecimalString(priceScaled, 2), locale);
  return `${sign}${currencySymbol("INR", locale)}${text}`;
}

/** A scaled value back into a form field: 12505000 → "1250.5". */
export const scaledToInputString = (scaled: number): string => scaledToDecimalString(scaled);
