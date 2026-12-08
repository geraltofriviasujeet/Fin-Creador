import {
  formatUnits,
  MAX_PRICE_SCALED,
  MAX_UNITS_SCALED,
  investedMinorWithinLimit,
  isIsoDate,
  parseAmount,
  parseScaledInput,
  priceForAmount,
  type ScaledInputError,
  unitsForAmount,
} from "@fin-creador/domain";
import { z } from "zod";

// Investments (Sprint 7), shared by web and mobile. Mirrors the investments migration: the
// database checks ranges, the invested cap, ownership and the buy date again. Units and the
// buy price per unit are typed with up to 4 decimals and stored as scaled integers.

const text = z
  .string()
  .optional()
  .transform((v) => (v ?? "").trim());
const uuidOrEmpty = (message: string) => text.pipe(z.union([z.literal(""), z.uuid({ message })]));

const UNITS_MESSAGES: Record<ScaledInputError, string> = {
  empty: "Enter the number of units",
  invalid: "Enter a number, e.g. 12.5",
  too_many_decimals: "Use at most 4 decimal places",
  zero: "Units must be more than zero",
  too_large: "That's too many units",
};

const PRICE_MESSAGES: Record<ScaledInputError, string> = {
  empty: "Enter the buy price per unit",
  invalid: "Enter a price, e.g. 1,250.50",
  too_many_decimals: "Use at most 4 decimal places",
  zero: "Enter the buy price per unit",
  too_large: "The price is too large",
};

const NAV_MESSAGES: Record<ScaledInputError, string> = {
  empty: "Enter the NAV",
  invalid: "Enter a NAV, e.g. 52.3456",
  too_many_decimals: "Use at most 4 decimal places",
  zero: "The NAV must be more than zero",
  too_large: "The NAV is too large",
};

/**
 * "Paid from" / "Received in" (14.8b): an account id, or NO_ACCOUNT ("Already own this" on a
 * buy, "Don't add to any account" on a sale). Empty is NO_ACCOUNT too, as before 14.8b.
 */
export const NO_ACCOUNT = "none";
const accountChoice = (message: string) =>
  text.pipe(z.union([z.literal(""), z.literal(NO_ACCOUNT), z.uuid({ message })])).transform((v) => (v === "" || v === NO_ACCOUNT ? null : v));

/** Asked for when a fund is bought by amount and neither the units nor the NAV are known. */
export const UNITS_OR_NAV = "Enter the units from your statement, or the NAV on the buy date";

/**
 * Add a holding record (no `holdingId`: instrument and request key required) or edit one
 * (`holdingId`; the instrument never changes, so `instrumentId` is ignored). A buy price of 0
 * is allowed (e.g. bonus or gifted units). `today` is the person's local date.
 *
 * A purchase (14.8b) is entered by units and price (`entry` "units", the default) or, for a
 * mutual fund, by the amount paid (`entry` "amount") with either the units (the price per unit
 * is then amount ÷ units) or the NAV in `buyPrice` (the units are then amount ÷ NAV). Both are
 * stored as units and price per unit, rounded once to 4 decimals.
 */
export function holdingFormSchema({ today }: { today: string }) {
  return z
    .object({
      holdingId: uuidOrEmpty("Holding not found"),
      instrumentId: uuidOrEmpty("Choose a fund or share from the search"),
      units: text,
      buyPrice: text,
      buyDate: text,
      idempotencyKey: uuidOrEmpty("Please reopen the form and try again"),
      entry: text.pipe(z.enum(["", "units", "amount"])),
      amount: text,
      accountId: accountChoice("Choose the account you paid from"),
      // 14.8c: the SIP instalment this new purchase records (both or neither).
      sipId: uuidOrEmpty("SIP not found"),
      sipDate: text,
    })
    .transform((v, ctx) => {
      const fail = (path: string, message: string) => {
        ctx.addIssue({ code: "custom", path: [path], message });
        return z.NEVER;
      };
      if (!v.holdingId && (v.sipId !== "") !== (v.sipDate !== "")) return fail("sipId", "Please reopen the form and try again");
      if (v.sipDate !== "" && !isIsoDate(v.sipDate)) return fail("sipId", "Please reopen the form and try again");
      if (!v.holdingId) {
        if (!v.instrumentId) return fail("instrumentId", "Choose a fund or share from the search");
        if (!v.idempotencyKey) return fail("idempotencyKey", "Please reopen the form and try again");
      }
      let units: { scaled: number };
      let price: { scaled: number };
      if (v.entry === "amount") {
        const amount = parseAmount(v.amount, "INR");
        if (!amount.ok) return fail("amount", amount.error === "empty" ? "Enter the amount you paid" : "Enter an amount, e.g. 5,000");
        if (v.units !== "") {
          const u = parseScaledInput(v.units, { max: MAX_UNITS_SCALED });
          if (!u.ok) return fail("units", UNITS_MESSAGES[u.error]);
          const p = priceForAmount(amount.minor, u.scaled);
          if (p === null) return fail("amount", "That amount is too large for these units");
          units = u;
          price = { scaled: p };
        } else if (v.buyPrice !== "") {
          const nav = parseScaledInput(v.buyPrice, { max: MAX_PRICE_SCALED });
          if (!nav.ok) return fail("buyPrice", NAV_MESSAGES[nav.error]);
          const u = unitsForAmount(amount.minor, nav.scaled);
          if (u === null) return fail("amount", "That amount buys too few or too many units at this NAV");
          units = { scaled: u };
          price = nav;
        } else {
          return fail("units", UNITS_OR_NAV);
        }
      } else {
        const u = parseScaledInput(v.units, { max: MAX_UNITS_SCALED });
        if (!u.ok) return fail("units", UNITS_MESSAGES[u.error]);
        const p = parseScaledInput(v.buyPrice, { max: MAX_PRICE_SCALED, allowZero: true });
        if (!p.ok) return fail("buyPrice", PRICE_MESSAGES[p.error]);
        units = u;
        price = p;
      }
      if (investedMinorWithinLimit(units.scaled, price.scaled) === null) {
        return fail("buyPrice", "Units × buy price is too large");
      }
      if (!isIsoDate(v.buyDate)) return fail("buyDate", "Enter a valid date");
      if (v.buyDate > today) return fail("buyDate", "The buy date can't be in the future");
      return {
        holdingId: v.holdingId || null,
        instrumentId: v.holdingId ? null : v.instrumentId,
        unitsScaled: units.scaled,
        buyPriceScaled: price.scaled,
        buyDate: v.buyDate,
        idempotencyKey: v.holdingId ? null : v.idempotencyKey,
        accountId: v.accountId,
        sipId: v.holdingId || !v.sipId ? null : v.sipId,
        sipDate: v.holdingId || !v.sipId ? null : v.sipDate,
      };
    });
}

export type HoldingFormOutput = z.output<ReturnType<typeof holdingFormSchema>>;

const SALE_UNITS_MESSAGES: Record<ScaledInputError, string> = { ...UNITS_MESSAGES, empty: "Enter the units you sold" };
const SALE_PRICE_MESSAGES: Record<ScaledInputError, string> = {
  empty: "Enter the price per unit",
  invalid: "Enter a price, e.g. 1,250.50",
  too_many_decimals: "Use at most 4 decimal places",
  zero: "The price must be more than zero",
  too_large: "The price is too large",
};

/** "You hold 12.5 units": the form says how many can be sold. */
export const sellTooMany = (heldText: string) => `You can't sell more than you hold (${heldText} units)`;

/**
 * Sell (14.8b): add a sale (no `saleId`: instrument and request key required) or edit one.
 * By units and price per unit, or (a fund) by the amount received and the NAV (units = amount ÷
 * NAV). `heldUnitsScaled` is what may be sold (for an edit, including the sale's own units);
 * the database checks it again, date by date (FC081).
 */
export function saleFormSchema({ today, heldUnitsScaled }: { today: string; heldUnitsScaled: number }) {
  return z
    .object({
      saleId: uuidOrEmpty("Sale not found"),
      instrumentId: uuidOrEmpty("Holding not found"),
      units: text,
      price: text,
      soldOn: text,
      idempotencyKey: uuidOrEmpty("Please reopen the form and try again"),
      entry: text.pipe(z.enum(["", "units", "amount"])),
      amount: text,
      accountId: accountChoice("Choose the account the money went into"),
    })
    .transform((v, ctx) => {
      const fail = (path: string, message: string) => {
        ctx.addIssue({ code: "custom", path: [path], message });
        return z.NEVER;
      };
      if (!v.saleId) {
        if (!v.instrumentId) return fail("instrumentId", "Holding not found");
        if (!v.idempotencyKey) return fail("idempotencyKey", "Please reopen the form and try again");
      }
      const p = parseScaledInput(v.price, { max: MAX_PRICE_SCALED });
      let unitsScaled: number;
      if (v.entry === "amount") {
        const amount = parseAmount(v.amount, "INR");
        if (!amount.ok) return fail("amount", amount.error === "empty" ? "Enter the amount you received" : "Enter an amount, e.g. 5,000");
        if (!p.ok) return fail("price", NAV_MESSAGES[p.error]);
        const u = unitsForAmount(amount.minor, p.scaled);
        if (u === null) return fail("amount", "That amount is too few or too many units at this NAV");
        unitsScaled = u;
      } else {
        const u = parseScaledInput(v.units, { max: MAX_UNITS_SCALED });
        if (!u.ok) return fail("units", SALE_UNITS_MESSAGES[u.error]);
        if (!p.ok) return fail("price", SALE_PRICE_MESSAGES[p.error]);
        unitsScaled = u.scaled;
      }
      if (unitsScaled > heldUnitsScaled) return fail(v.entry === "amount" ? "amount" : "units", sellTooMany(formatUnits(heldUnitsScaled)));
      if (investedMinorWithinLimit(unitsScaled, p.scaled) === null) return fail("price", "Units × price is too large");
      if (!isIsoDate(v.soldOn)) return fail("soldOn", "Enter a valid date");
      if (v.soldOn > today) return fail("soldOn", "The sale date can't be in the future");
      return {
        saleId: v.saleId || null,
        instrumentId: v.saleId ? null : v.instrumentId,
        unitsScaled,
        priceScaled: p.scaled,
        soldOn: v.soldOn,
        idempotencyKey: v.saleId ? null : v.idempotencyKey,
        accountId: v.accountId,
      };
    });
}

export type SaleFormOutput = z.output<ReturnType<typeof saleFormSchema>>;

/** "Paid from" on an SIP (14.8c): none means the instalments move no money. */
export const SIP_NO_ACCOUNT_LABEL = "Don't take from any account";

/**
 * Set up an SIP on a mutual fund (no `sipId`: fund, day, start date and request key required) or
 * edit one (`sipId`: only the amount, end date and account change; the day and start date stay).
 * The amount is in INR. The first instalment can't be before `today` (the person's local date);
 * earlier purchases are added with "Add more". Mirrors investment_sips' checks (FC083, FC084).
 */
export function sipFormSchema({ today }: { today: string }) {
  return z
    .object({
      sipId: uuidOrEmpty("SIP not found"),
      instrumentId: uuidOrEmpty("Choose a mutual fund"),
      amount: text,
      dayOfMonth: text,
      startDate: text,
      endDate: text,
      accountId: accountChoice("Choose the account it is paid from"),
      idempotencyKey: uuidOrEmpty("Please reopen the form and try again"),
    })
    .transform((v, ctx) => {
      const fail = (path: string, message: string) => {
        ctx.addIssue({ code: "custom", path: [path], message });
        return z.NEVER;
      };
      if (!v.sipId) {
        if (!v.instrumentId) return fail("instrumentId", "Choose a mutual fund");
        if (!v.idempotencyKey) return fail("idempotencyKey", "Please reopen the form and try again");
      }
      const amount = parseAmount(v.amount, "INR");
      if (!amount.ok) return fail("amount", amount.error === "empty" ? "Enter the SIP amount" : "Enter an amount, e.g. 5,000");
      if (amount.minor <= 0) return fail("amount", "The amount must be more than zero");
      if (amount.minor > 10_000_000_000_000) return fail("amount", "That amount is too large");
      let dayOfMonth = 0;
      let startDate = "";
      if (!v.sipId) {
        dayOfMonth = /^\d{1,2}$/.test(v.dayOfMonth) ? Number(v.dayOfMonth) : 0;
        if (dayOfMonth < 1 || dayOfMonth > 31) return fail("dayOfMonth", "Enter a day from 1 to 31");
        if (!isIsoDate(v.startDate)) return fail("startDate", "Enter a valid date");
        if (v.startDate < today) return fail("startDate", "The first instalment can't be before today");
        startDate = v.startDate;
      }
      if (v.endDate !== "") {
        if (!isIsoDate(v.endDate)) return fail("endDate", "Enter a valid date");
        if (!v.sipId && v.endDate < startDate) return fail("endDate", "The end date can't be before the start");
      }
      return {
        sipId: v.sipId || null,
        instrumentId: v.sipId ? null : v.instrumentId,
        amountMinor: amount.minor,
        dayOfMonth: v.sipId ? null : dayOfMonth,
        startDate: v.sipId ? null : startDate,
        endDate: v.endDate === "" ? null : v.endDate,
        accountId: v.accountId,
        idempotencyKey: v.sipId ? null : v.idempotencyKey,
      };
    });
}

export type SipFormOutput = z.output<ReturnType<typeof sipFormSchema>>;
