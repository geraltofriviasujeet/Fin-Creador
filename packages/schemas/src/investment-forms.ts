import {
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
    })
    .transform((v, ctx) => {
      const fail = (path: string, message: string) => {
        ctx.addIssue({ code: "custom", path: [path], message });
        return z.NEVER;
      };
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
      };
    });
}

export type HoldingFormOutput = z.output<ReturnType<typeof holdingFormSchema>>;
