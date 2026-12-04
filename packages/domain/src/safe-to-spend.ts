// Safe to spend today and the runs-short warning (Sprint 13a PR 3), with the final rule
// (docs/sprint-plan.md, decisions log 2026-11-24 "Daily spend limit: final rule"):
//
//   Safe to spend today = (money left − bills due before the window ends) ÷ days left in the
//   window, today included. The window ends the day before the next income, or at the month's
//   end when there is no recurring income. Goal saving is worked out (the "For goals" figure)
//   but not subtracted.
//
// Bills include overdue ones (unpaid, due before today): they are due now (owner, 2026-11-23).
//
// Pure and exact: money in integer minor units, the division rounded down to a whole minor
// unit. Only the display rounds to whole units (down for amounts to spend, up for a
// shortfall). "Today" is the date in the profile time zone, read from the bundled offset table
// (local-time.ts), so no Intl is used and web and phone get the same figure.
import { type IsoDate, addDays, monthRange, parseIsoDate } from "./dates";
import { currencyMinorDigits } from "./currency";
import { type AccountKind, type LiabilityKind, isMoneyAccountKind } from "./holdings";
import { localDateTime } from "./local-time";
import { addMinor } from "./money";
import { type Schedule, isOccurrence, latestOccurrenceOnOrBefore, nextOccurrenceAfter } from "./recurrence";

export interface SafeToSpendAccount {
  id: string;
  name: string;
  /** Only money accounts (bank, cash, other) count; liability accounts never do. */
  kind: AccountKind | LiabilityKind;
  currency: string;
  archived: boolean;
  /**
   * The current balance, every posted entry included (today's too). The runs-short warning uses
   * it as is, so money added or moved in today counts at once (14.0a).
   */
  balanceMinor: number;
  /**
   * Today's everyday spending (expenses less refunds, the entries spentTodayMinor counts) and
   * money lent today, out of this account. The daily figure adds it back, since "left today"
   * subtracts them; omitted means 0. May be negative when refunds are larger.
   */
  spentTodayMinor?: number;
}

export interface SafeToSpendIncome {
  id: string;
  name: string;
  schedule: Schedule;
  /** Expected amount per occurrence; the largest picks the main income (goal due dates). */
  amountMinor: number;
  currency: string;
  archived: boolean;
  /**
   * Entries posted from this income today (not voided), by the account they went into. Only
   * flags a payday as recorded: the amounts are already in the accounts' balances.
   */
  recordedToday: readonly { accountId: string; amountMinor: number }[];
}

export interface SafeToSpendBill {
  id: string;
  /** "Rent", "HDFC card", "Car loan EMI". */
  name: string;
  /** A date before today means overdue: it still counts, as due now. */
  dueDate: IsoDate;
  /** Still to pay. Paid or skipped bills are not passed in. */
  amountMinor: number;
  currency: string;
  /** The account it is paid from, or null when none is set (counted in the total only). */
  accountId: string | null;
}

export interface SafeToSpendGoal {
  id: string;
  name: string;
  monthlySavingMinor: number;
  currency: string;
  /** Money put toward the goal (recent entries are enough: the current pay cycle or month). */
  contributions: readonly { date: IsoDate; amountMinor: number }[];
}

export interface SafeToSpendInput {
  now: Date;
  /** Profile time zone (IANA). An unknown zone falls back as resolveTimeZone describes. */
  timeZone: string;
  /** Profile currency: only accounts, incomes, bills and goals in it count. */
  currency: string;
  accounts: readonly SafeToSpendAccount[];
  incomes: readonly SafeToSpendIncome[];
  bills: readonly SafeToSpendBill[];
  goals: readonly SafeToSpendGoal[];
  /** Spending today in the profile currency (spend-limit.ts everydaySpendingMinor). Reduces "left today" only. */
  spentTodayMinor: number;
  /**
   * Money lent today from counted accounts (not voided), in the profile currency. Not spending:
   * it lowers "left today" at once; from tomorrow the lower balance carries it (decisions log
   * 2026-11-29 "Money lent"). 0 when none.
   */
  lentTodayMinor?: number;
}

export interface AccountShortfall {
  accountId: string;
  accountName: string;
  /** The first bill that takes the account below zero. */
  bill: { id: string; name: string; dueDate: IsoDate };
  /** How far below zero the account is right after that bill. */
  shortAfterBillMinor: number;
  /** How far below zero it is after every bill in the window. */
  shortByEndMinor: number;
}

export interface SafeToSpendResult {
  today: IsoDate;
  /** Last day of the window (inclusive): the day before the next income, or the month's end. */
  lastDay: IsoDate;
  /** The next recurring income date, or null when there is none (the window ends at month end). */
  nextIncomeDate: IsoDate | null;
  /** Today through lastDay: at least 1. */
  days: number;
  /** Counted accounts' current balances, with today's everyday spending and lending added back. */
  moneyLeftMinor: number;
  /** Counted accounts' current balances as they are now (today's entries included). */
  currentMinor: number;
  /** Unpaid bills due through `lastDay`, overdue ones included, oldest first. */
  bills: SafeToSpendBill[];
  /** All of `bills`, overdue included. */
  billsMinor: number;
  /** The part of billsMinor that is overdue (due before today). */
  overdueMinor: number;
  /** Goal saving still due (shown as "For goals"); not subtracted from the daily figure. */
  goalSavingMinor: number;
  /** Money left after bills: money left − bills. Negative when the bills need more. */
  availableMinor: number;
  /** −availableMinor when that is negative, else 0. */
  shortMinor: number;
  /** Accounts whose bills in the window take them below zero, in account order. */
  shortAccounts: AccountShortfall[];
  /** availableMinor ÷ days, rounded down to a whole minor unit; 0 when short. */
  dailyMinor: number;
  /** Money lent today (input.lentTodayMinor): lowers leftTodayMinor, never counted as spending. */
  lentTodayMinor: number;
  /** dailyMinor − today's spending − money lent today (negative once they pass it). */
  leftTodayMinor: number;
  /** Today is an income date but that income is not recorded yet, so it is not counted. */
  paydayPending: boolean;
}

function checkMinor(value: number, name: string, allowNegative = false) {
  if (!Number.isSafeInteger(value) || (!allowNegative && value < 0)) {
    throw new RangeError(`${name} must be a ${allowNegative ? "" : "non-negative "}safe integer of minor units`);
  }
}

function dayNumber(date: IsoDate): number {
  const p = parseIsoDate(date);
  if (!p) throw new RangeError(`Not an ISO date: ${date}`);
  return Date.UTC(p.year, p.month - 1, p.day) / 86_400_000;
}

/** Whole days from `from` to `to` (to − from). */
const daysBetween = (from: IsoDate, to: IsoDate) => dayNumber(to) - dayNumber(from);

/** Earliest next occurrence after `today` among the incomes, with the incomes that have one. */
export function nextIncomeDate(incomes: readonly SafeToSpendIncome[], today: IsoDate): IsoDate | null {
  let next: IsoDate | null = null;
  for (const income of incomes) {
    const date = nextOccurrenceAfter(income.schedule, today);
    if (date && (next === null || date < next)) next = date;
  }
  return next;
}

/**
 * The income goal saving falls due with: the largest expected amount among incomes that still
 * have dates ahead (ties: the earlier start date, then id).
 */
function mainIncome(incomes: readonly SafeToSpendIncome[], today: IsoDate): SafeToSpendIncome | null {
  const ongoing = incomes.filter((i) => nextOccurrenceAfter(i.schedule, today) !== null);
  ongoing.sort(
    (a, b) =>
      b.amountMinor - a.amountMinor ||
      (a.schedule.startDate < b.schedule.startDate ? -1 : a.schedule.startDate > b.schedule.startDate ? 1 : 0) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return ongoing[0] ?? null;
}

/** Monthly saving still due since `dueDate`: the saving minus what was put toward it since then. */
function goalStillDue(goals: readonly SafeToSpendGoal[], dueDate: IsoDate | null, today: IsoDate): number {
  if (dueDate === null) return 0;
  return addMinor(
    ...goals.map((goal) => {
      const put = addMinor(...goal.contributions.filter((c) => c.date >= dueDate && c.date <= today).map((c) => c.amountMinor));
      return Math.max(0, addMinor(goal.monthlySavingMinor, -put));
    }),
  );
}

function shortfalls(
  accounts: readonly { account: Pick<SafeToSpendAccount, "id" | "name">; balanceMinor: number }[],
  bills: readonly SafeToSpendBill[],
): AccountShortfall[] {
  const result: AccountShortfall[] = [];
  for (const { account, balanceMinor } of accounts) {
    let running = balanceMinor;
    let first: Omit<AccountShortfall, "shortByEndMinor"> | null = null;
    for (const bill of bills) {
      if (bill.accountId !== account.id) continue;
      running = addMinor(running, -bill.amountMinor);
      if (first === null && running < 0) {
        first = {
          accountId: account.id,
          accountName: account.name,
          bill: { id: bill.id, name: bill.name, dueDate: bill.dueDate },
          shortAfterBillMinor: -running,
        };
      }
    }
    if (first) result.push({ ...first, shortByEndMinor: -running });
  }
  return result;
}

/** Safe to spend today: a daily figure to the day before the next income, or to the month's end. */
export function safeToSpend(input: SafeToSpendInput): SafeToSpendResult {
  const { currency } = input;
  checkMinor(input.spentTodayMinor, "Today's spending");
  const lentTodayMinor = input.lentTodayMinor ?? 0;
  checkMinor(lentTodayMinor, "Money lent today");
  for (const a of input.accounts) {
    checkMinor(a.balanceMinor, "Account balance", true);
    checkMinor(a.spentTodayMinor ?? 0, "Spent today from the account", true);
  }
  for (const i of input.incomes) {
    checkMinor(i.amountMinor, "Income amount");
    for (const r of i.recordedToday) checkMinor(r.amountMinor, "Recorded income");
  }
  for (const b of input.bills) checkMinor(b.amountMinor, "Bill amount");
  for (const g of input.goals) {
    checkMinor(g.monthlySavingMinor, "Goal saving");
    for (const c of g.contributions) checkMinor(c.amountMinor, "Goal contribution");
  }

  const today = localDateTime(input.now, input.timeZone).date;
  const counted = input.accounts.filter((a) => !a.archived && isMoneyAccountKind(a.kind) && a.currency === currency);
  const incomes = input.incomes.filter((i) => !i.archived && i.currency === currency);
  const goals = input.goals.filter((g) => g.currency === currency);
  const next = nextIncomeDate(incomes, today);

  // Payday: an income due today. Once recorded it is in the balance already.
  const payday = next === null ? [] : incomes.filter((i) => isOccurrence(i.schedule, today));
  // The shortfall works on the live balance; the daily figure adds today's spending back,
  // because "left today" subtracts it (otherwise it would count twice).
  const balances = counted.map((account) => ({ account, balanceMinor: account.balanceMinor }));
  const moneyLeftMinor = addMinor(...counted.map((a) => addMinor(a.balanceMinor, a.spentTodayMinor ?? 0)));

  const lastDay = next === null ? monthRange(today).end : addDays(next, -1);
  const bills = input.bills
    // Overdue bills (before today) are due now, so they count too.
    .filter((b) => b.currency === currency && b.dueDate <= lastDay)
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const billsMinor = addMinor(...bills.map((b) => b.amountMinor));
  const overdueMinor = addMinor(...bills.filter((b) => b.dueDate < today).map((b) => b.amountMinor));

  // Goal saving falls due on the main income's date (a monthly main income), so it follows
  // the pay cycle; otherwise, and with no income, on the 1st of the calendar month. A main
  // income whose first date is still ahead has no pay cycle yet: the 1st of the month too, so
  // the goal is never dropped.
  const main = next === null ? null : mainIncome(incomes, today);
  const goalDueDate =
    (main && main.schedule.frequency === "monthly" ? latestOccurrenceOnOrBefore(main.schedule, today) : null) ?? monthRange(today).start;
  const goalSavingMinor = goalStillDue(goals, goalDueDate, today);

  // Final rule (owner, 2026-11-24): goals are not subtracted.
  const availableMinor = addMinor(moneyLeftMinor, -billsMinor);
  const days = daysBetween(today, lastDay) + 1;
  const dailyMinor = availableMinor > 0 ? Number(BigInt(availableMinor) / BigInt(days)) : 0;
  return {
    today,
    lastDay,
    nextIncomeDate: next,
    days,
    moneyLeftMinor,
    currentMinor: addMinor(...counted.map((a) => a.balanceMinor)),
    bills,
    billsMinor,
    overdueMinor,
    goalSavingMinor,
    availableMinor,
    shortMinor: availableMinor < 0 ? -availableMinor : 0,
    shortAccounts: shortfalls(balances, bills),
    dailyMinor,
    lentTodayMinor,
    leftTodayMinor: addMinor(dailyMinor, -input.spentTodayMinor, -lentTodayMinor),
    paydayPending: payday.some((i) => i.recordedToday.length === 0),
  };
}

export interface DraftMove {
  accountId: string;
  accountName: string;
  currency: string;
  /** The account's balance now, without the draft (for an edit: without the entry being edited). */
  beforeMinor: number;
  /** The same balance with the draft. */
  afterMinor: number;
}

export interface DraftShortfall extends AccountShortfall {
  /** The account was already short for its bills before the draft (the draft makes it worse). */
  alreadyShort: boolean;
}

/**
 * The runs-short warning on Add (Sprint 13b): the first account the draft takes money out of
 * that is then too low for its unpaid bills before the next income. `bills` are the window's
 * bills (SafeToSpendResult.bills: overdue ones included, oldest first); only bills paid from
 * the account and in its currency count. Same rule as Home's shortAccounts, run on the balance
 * after the draft. A draft that adds money or leaves the balance unchanged never warns.
 * Informational only: saving is still allowed.
 */
export function runsShortAfterDraft(moves: readonly DraftMove[], bills: readonly SafeToSpendBill[]): DraftShortfall | null {
  for (const move of moves) {
    checkMinor(move.beforeMinor, "Balance before", true);
    checkMinor(move.afterMinor, "Balance after", true);
  }
  for (const b of bills) checkMinor(b.amountMinor, "Bill amount");
  for (const move of moves) {
    if (move.afterMinor >= move.beforeMinor) continue;
    const own = bills.filter((b) => b.accountId === move.accountId && b.currency === move.currency);
    const account = { id: move.accountId, name: move.accountName };
    const [after] = shortfalls([{ account, balanceMinor: move.afterMinor }], own);
    if (!after) continue;
    const [before] = shortfalls([{ account, balanceMinor: move.beforeMinor }], own);
    return { ...after, alreadyShort: before !== undefined };
  }
  return null;
}

function wholeUnit(currency: string): number {
  return 10 ** currencyMinorDigits(currency);
}

/** Rounded down to a whole unit of the currency, in minor units (₹1,090.90 → ₹1,090). */
export function floorToWholeMinor(amountMinor: number, currency: string): number {
  checkMinor(amountMinor, "Amount", true);
  const unit = wholeUnit(currency);
  return amountMinor - (((amountMinor % unit) + unit) % unit);
}

/** Rounded up to a whole unit of the currency, so a shortfall is never understated. */
export function ceilToWholeMinor(amountMinor: number, currency: string): number {
  const floor = floorToWholeMinor(amountMinor, currency);
  return floor === amountMinor ? floor : addMinor(floor, wholeUnit(currency));
}
