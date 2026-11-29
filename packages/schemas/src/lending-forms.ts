import { AMOUNT_ERROR_MESSAGES, formatMoney, isIsoDate, parseAmount, shortfallMinor } from "@fin-creador/domain";
import { z } from "zod";
import { NO_DIGITS, REASON_DIGITS } from "./card-forms";
import { hasDigitRun } from "./digits";
import type { PayingAccount } from "./loan-forms";

// Money lent (migration 20261129120000_money_lent.sql), shared by web and mobile. Mirrors the
// database rules; the database checks every one again. Lending lowers the account it came
// from (not an expense); money back raises the account it goes into (not income).

export const LENDING_PERSON_MAX = 80;
export const LENDING_NOTE_MAX = 120;

const text = z
  .string()
  .optional()
  .transform((v) => (v ?? "").trim());
const uuidOrEmpty = (message: string) => text.pipe(z.union([z.literal(""), z.uuid({ message })]));
const REOPEN = "Please reopen the form and try again";

type Ctx = z.RefinementCtx;
const fail = (ctx: Ctx, path: string, message: string) => {
  ctx.addIssue({ code: "custom", path: [path], message });
  return z.NEVER;
};

/** "You need ₹X more in HDFC to lend this", with `params.shortfallMinor` for "Lend anyway". */
export function lendShortfallMessage(shortMinor: number, accountName: string, currency: string): string {
  return `You need ${formatMoney(shortMinor, { currency })} more in ${accountName} to lend this`;
}

function person(ctx: Ctx, value: string): string | typeof z.NEVER {
  const v = value.replace(/\s+/g, " ");
  if (!v) return fail(ctx, "person", "Enter who you lent it to");
  if (v.length > LENDING_PERSON_MAX) return fail(ctx, "person", `Keep it under ${LENDING_PERSON_MAX} characters`);
  if (hasDigitRun(v, 1)) return fail(ctx, "person", NO_DIGITS);
  return v;
}

function note(ctx: Ctx, value: string): string | null | typeof z.NEVER {
  const v = value.replace(/\s+/g, " ");
  if (!v) return null;
  if (v.length > LENDING_NOTE_MAX) return fail(ctx, "note", `Keep it under ${LENDING_NOTE_MAX} characters`);
  if (hasDigitRun(v, 4)) return fail(ctx, "note", REASON_DIGITS);
  return v;
}

function account(ctx: Ctx, accounts: readonly PayingAccount[], id: string, currency: string, missing: string): PayingAccount | typeof z.NEVER {
  const a = accounts.find((x) => x.id === id);
  if (!a) return fail(ctx, "accountId", missing);
  if (a.currency !== currency) return fail(ctx, "accountId", `Choose an account in ${currency}`);
  return a;
}

/** A date on or before today, not before `earliest` nor before the account's opening balance. */
function pastDate(
  ctx: Ctx,
  path: string,
  value: string,
  { today, earliest, before, account: a }: { today: string; earliest?: string | null; before?: string; account: PayingAccount },
): string | typeof z.NEVER {
  const d = value || today;
  if (!isIsoDate(d)) return fail(ctx, path, "Enter a valid date");
  if (d > today) return fail(ctx, path, "The date can't be in the future");
  if (earliest && d < earliest) return fail(ctx, path, before ?? "That date is too early");
  if (d < a.openingBalanceDate) return fail(ctx, path, "That date is before this account's opening balance");
  return d;
}

function expectedDate(ctx: Ctx, value: string, { lentOn, notBefore }: { lentOn: string; notBefore: string | null }): string | null | typeof z.NEVER {
  if (!value) return null;
  if (!isIsoDate(value)) return fail(ctx, "expectedOn", "Enter a valid date");
  if (value < lentOn) return fail(ctx, "expectedOn", "The return date can't be before you lent the money");
  if (notBefore && value < notBefore) return fail(ctx, "expectedOn", "Choose today or a later date");
  return value;
}

function lendShortfall(ctx: Ctx, a: PayingAccount, availableMinor: number, amountMinor: number, currency: string, allow: boolean): boolean {
  const short = shortfallMinor(availableMinor, amountMinor);
  if (short > 0 && !allow) {
    ctx.addIssue({ code: "custom", path: ["accountId"], message: lendShortfallMessage(short, a.name, currency), params: { shortfallMinor: short } });
    return true;
  }
  return false;
}

/**
 * Lend money: to whom (a name, no digits), how much, from which bank, cash or other account,
 * on which date (today by default), an optional return date and note. Lending more than the
 * account holds asks first ("Lend anyway").
 */
export function lendFormSchema({ today, currency, accounts }: { today: string; currency: string; accounts: readonly PayingAccount[] }) {
  return z
    .object({
      person: text,
      amount: text,
      accountId: text,
      lentOn: text,
      expectedOn: text,
      note: text,
      allowShortfall: text,
      idempotencyKey: uuidOrEmpty(REOPEN),
    })
    .transform((v, ctx) => {
      if (!v.idempotencyKey) return fail(ctx, "idempotencyKey", REOPEN);
      const who = person(ctx, v.person);
      if (who === z.NEVER) return z.NEVER;
      const amount = parseAmount(v.amount, currency);
      if (!amount.ok) return fail(ctx, "amount", AMOUNT_ERROR_MESSAGES[amount.error]);
      const from = account(ctx, accounts, v.accountId, currency, "Choose the account the money came from");
      if (from === z.NEVER) return z.NEVER;
      const lentOn = pastDate(ctx, "lentOn", v.lentOn, { today, account: from });
      if (lentOn === z.NEVER) return z.NEVER;
      const expectedOn = expectedDate(ctx, v.expectedOn, { lentOn, notBefore: null });
      if (expectedOn === z.NEVER) return z.NEVER;
      const n = note(ctx, v.note);
      if (n === z.NEVER) return z.NEVER;
      const allowShortfall = v.allowShortfall === "true";
      if (lendShortfall(ctx, from, from.balanceMinor, amount.minor, currency, allowShortfall)) return z.NEVER;
      return {
        person: who,
        amountMinor: amount.minor,
        accountId: from.id,
        lentOn,
        expectedOn,
        note: n,
        allowShortfall,
        idempotencyKey: v.idempotencyKey,
      };
    });
}

export type LendFormOutput = z.output<ReturnType<typeof lendFormSchema>>;

/** Change the person, the note and the expected return date (a new one is today or later). */
export function lendingDetailsFormSchema({ today, lentOn, currentExpectedOn }: { today: string; lentOn: string; currentExpectedOn: string | null }) {
  return z
    .object({ lendingId: text.pipe(z.uuid({ message: "Entry not found" })), person: text, expectedOn: text, note: text })
    .transform((v, ctx) => {
      const who = person(ctx, v.person);
      if (who === z.NEVER) return z.NEVER;
      const keeps = currentExpectedOn !== null && v.expectedOn === currentExpectedOn;
      const expectedOn = expectedDate(ctx, v.expectedOn, { lentOn, notBefore: keeps ? null : today });
      if (expectedOn === z.NEVER) return z.NEVER;
      const n = note(ctx, v.note);
      if (n === z.NEVER) return z.NEVER;
      return { lendingId: v.lendingId, person: who, expectedOn, note: n };
    });
}

export type LendingDetailsFormOutput = z.output<ReturnType<typeof lendingDetailsFormSchema>>;

/**
 * Change the amount, the date or the account it came from. Not below what has come back, not
 * dated after the first money back, not after the return date. The checks run as if the old
 * amount were already back in its account.
 */
export function lendingMoneyFormSchema({
  today,
  currency,
  accounts,
  receivedMinor,
  firstBackOn,
  expectedOn,
  old,
}: {
  today: string;
  currency: string;
  accounts: readonly PayingAccount[];
  receivedMinor: number;
  firstBackOn: string | null;
  expectedOn: string | null;
  old: { accountId: string; amountMinor: number };
}) {
  return z
    .object({
      lendingId: text.pipe(z.uuid({ message: "Entry not found" })),
      amount: text,
      accountId: text,
      lentOn: text,
      allowShortfall: text,
      idempotencyKey: uuidOrEmpty(REOPEN),
    })
    .transform((v, ctx) => {
      if (!v.idempotencyKey) return fail(ctx, "idempotencyKey", REOPEN);
      const amount = parseAmount(v.amount, currency);
      if (!amount.ok) return fail(ctx, "amount", AMOUNT_ERROR_MESSAGES[amount.error]);
      if (amount.minor < receivedMinor) {
        return fail(ctx, "amount", `Enter at least what has come back (${formatMoney(receivedMinor, { currency })})`);
      }
      const from = account(ctx, accounts, v.accountId, currency, "Choose the account the money came from");
      if (from === z.NEVER) return z.NEVER;
      const lentOn = pastDate(ctx, "lentOn", v.lentOn, { today, account: from });
      if (lentOn === z.NEVER) return z.NEVER;
      if (firstBackOn && lentOn > firstBackOn) return fail(ctx, "lentOn", "That's after money came back");
      if (expectedOn && lentOn > expectedOn) return fail(ctx, "lentOn", "That's after the return date");
      const allowShortfall = v.allowShortfall === "true";
      const available = from.balanceMinor + (from.id === old.accountId ? old.amountMinor : 0);
      if (lendShortfall(ctx, from, available, amount.minor, currency, allowShortfall)) return z.NEVER;
      return { lendingId: v.lendingId, amountMinor: amount.minor, accountId: from.id, lentOn, allowShortfall, idempotencyKey: v.idempotencyKey };
    });
}

export type LendingMoneyFormOutput = z.output<ReturnType<typeof lendingMoneyFormSchema>>;

/**
 * Money back (part or full) into a bank, cash or other account, at most what is still owed;
 * "Mark settled" is this form with the rest prefilled. For an edit, `owedMinor` includes the
 * receipt being changed.
 */
export function lentReceiptFormSchema({
  today,
  currency,
  accounts,
  lentOn,
  owedMinor,
}: {
  today: string;
  currency: string;
  accounts: readonly PayingAccount[];
  lentOn: string;
  owedMinor: number;
}) {
  return z
    .object({ amount: text, accountId: text, receivedOn: text, idempotencyKey: uuidOrEmpty(REOPEN) })
    .transform((v, ctx) => {
      if (!v.idempotencyKey) return fail(ctx, "idempotencyKey", REOPEN);
      const amount = parseAmount(v.amount, currency);
      if (!amount.ok) return fail(ctx, "amount", AMOUNT_ERROR_MESSAGES[amount.error]);
      if (amount.minor > owedMinor) return fail(ctx, "amount", `That's more than is still owed (${formatMoney(owedMinor, { currency })})`);
      const into = account(ctx, accounts, v.accountId, currency, "Choose the account the money went into");
      if (into === z.NEVER) return z.NEVER;
      const receivedOn = pastDate(ctx, "receivedOn", v.receivedOn, { today, earliest: lentOn, before: "That date is before you lent the money", account: into });
      if (receivedOn === z.NEVER) return z.NEVER;
      return { amountMinor: amount.minor, accountId: into.id, receivedOn, idempotencyKey: v.idempotencyKey };
    });
}

export type LentReceiptFormOutput = z.output<ReturnType<typeof lentReceiptFormSchema>>;
