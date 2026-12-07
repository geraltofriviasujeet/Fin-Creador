import { type AccountShortfall, type IsoDate, type SafeToSpendBill, addDays, formatDayMonth, parseIsoDate, timeZoneOffsetMinutes } from "@fin-creador/domain";

// Reminders (14.7, phone only): local notifications scheduled on the phone, no push server.
// Pure (no React Native imports) so Vitest can test it; lib/reminders-store.ts schedules them.
//   - Bill due: 9 AM (profile time zone) the day before each upcoming bill, EMI, card due,
//     repayment or statutory due in Safe to spend's window.
//   - Money may run short: once when Home's runs-short warning appears (again only if it went
//     away and came back).
//   - Daily spend limit: once a day, when today's spending passes it.
// Text never has amounts or account names (they show on the lock screen); bill names only.

export type ReminderType = "bill" | "short" | "limit";
export type ReminderSettings = Record<ReminderType, boolean>;

/** What this phone keeps for one user under remindersKey (no amounts, no names). */
export type ReminderMemory = {
  settings: ReminderSettings;
  /** The explanation screen was answered ("Turn on" or "Not now"): it never shows again. */
  introAnswered: boolean;
  /** Runs-short warnings already notified ("accountId:billId"); trimmed to those still showing. */
  shortSent: string[];
  /** The day (profile time zone) the daily-limit notice went out. */
  limitSentOn: IsoDate | null;
};

export const REMINDERS_ON: ReminderSettings = { bill: true, short: true, limit: true };
export const EMPTY_MEMORY: ReminderMemory = { settings: REMINDERS_ON, introAnswered: false, shortSent: [], limitSentOn: null };

export const remindersKey = (userId: string) => `fincreador.reminders.${userId}`;

/** The hour (profile time zone) of the bill reminder on the day before. */
export const BILL_REMINDER_HOUR = 9;
/** iOS keeps at most 64 scheduled notifications per app; leave room. */
export const MAX_BILL_REMINDERS = 50;
const NAME_MAX = 60;

export const REMINDER_TEXT = {
  settingsTitle: "Notifications",
  settingsDescription: "Reminders on this phone. They never show amounts or account names.",
  off: "Notifications are off for FinCreador on this phone.",
  turnOn: "Turn on notifications",
  openSettings: "Open phone settings",
  failed: "We couldn’t save that. Please try again.",
  types: [
    { type: "bill", title: "Bill due", subtitle: "9 AM the day before a bill, EMI or card due" },
    { type: "short", title: "Money may run short", subtitle: "When a bill would leave an account short" },
    { type: "limit", title: "Daily spend limit", subtitle: "Once a day, when you pass your limit" },
  ] as const satisfies readonly { type: ReminderType; title: string; subtitle: string }[],
  introTitle: "Get reminders",
  introBody: "FinCreador can remind you on this phone:",
  introPoints: ["The day before a bill, EMI or card is due", "When a bill would leave an account short", "When you pass your daily spend limit"],
  introNote: "Reminders never show amounts. You can turn each one off in Settings → Notifications.",
  introYes: "Turn on reminders",
  introNo: "Not now",
} as const;

const isBool = (v: unknown): v is boolean => typeof v === "boolean";

export function parseMemory(raw: string | null): ReminderMemory {
  if (!raw) return EMPTY_MEMORY;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return EMPTY_MEMORY;
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return EMPTY_MEMORY;
  const o = v as Record<string, unknown>;
  const s = (o.settings && typeof o.settings === "object" ? o.settings : {}) as Record<string, unknown>;
  return {
    settings: { bill: isBool(s.bill) ? s.bill : true, short: isBool(s.short) ? s.short : true, limit: isBool(s.limit) ? s.limit : true },
    introAnswered: o.introAnswered === true,
    shortSent: Array.isArray(o.shortSent) ? o.shortSent.filter((x): x is string => typeof x === "string").slice(0, 100) : [],
    limitSentOn: typeof o.limitSentOn === "string" && parseIsoDate(o.limitSentOn) ? o.limitSentOn : null,
  };
}

export const serializeMemory = (m: ReminderMemory) => JSON.stringify(m);

/** The instant of a wall-clock time on `date` in `timeZone` (a time skipped by a DST change moves forward). */
export function wallClockInstant(date: IsoDate, hour: number, timeZone: string): Date {
  const p = parseIsoDate(date);
  if (!p) throw new RangeError(`Not an ISO date: ${date}`);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, hour);
  const first = asUtc - timeZoneOffsetMinutes(new Date(asUtc), timeZone) * 60_000;
  return new Date(asUtc - timeZoneOffsetMinutes(new Date(first), timeZone) * 60_000);
}

const cleanName = (name: string) => {
  const n = name.replace(/\s+/g, " ").trim() || "A bill";
  return n.length > NAME_MAX ? `${n.slice(0, NAME_MAX - 1)}…` : n;
};

export type BillReminder = { id: string; title: string; body: string; at: Date };

/**
 * One reminder per unpaid bill at 9 AM the day before it is due, only those still ahead of
 * `now` (a bill due today or overdue gets none), soonest first, at most MAX_BILL_REMINDERS.
 */
export function billReminders(bills: readonly Pick<SafeToSpendBill, "id" | "name" | "dueDate">[], now: Date, timeZone: string): BillReminder[] {
  const seen = new Set<string>();
  const out: BillReminder[] = [];
  for (const b of bills) {
    if (seen.has(b.id) || !parseIsoDate(b.dueDate)) continue;
    seen.add(b.id);
    const at = wallClockInstant(addDays(b.dueDate, -1), BILL_REMINDER_HOUR, timeZone);
    if (at.getTime() <= now.getTime()) continue;
    out.push({ id: b.id, title: "Bill due tomorrow", body: `${cleanName(b.name)} is due tomorrow.`, at });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id)).slice(0, MAX_BILL_REMINDERS);
}

export type Notice = { title: string; body: string };

const shortKey = (s: Pick<AccountShortfall, "accountId" | "bill">) => `${s.accountId}:${s.bill.id}`;

/**
 * The runs-short notice for warnings not yet notified, and the keys to keep (those showing now,
 * so one that goes away and comes back is notified again). Several new ones make one notice.
 */
export function shortfallNotice(shortAccounts: readonly Pick<AccountShortfall, "accountId" | "bill">[], sent: readonly string[]): { notice: Notice | null; sent: string[] } {
  const keys = shortAccounts.map(shortKey);
  const fresh = shortAccounts.filter((s) => !sent.includes(shortKey(s)));
  if (fresh.length === 0) return { notice: null, sent: keys };
  const first = fresh[0]!;
  const more = fresh.length > 1 ? ` and ${fresh.length - 1} more` : "";
  return {
    notice: {
      title: "Money may run short",
      body: `${cleanName(first.bill.name)} on ${formatDayMonth(first.bill.dueDate)}${more} may leave an account short. Open FinCreador to see.`,
    },
    sent: keys,
  };
}

/** The daily-limit notice: once a day, once today's spending passes the limit. */
export function limitNotice(limit: { today: { leftTodayMinor: number } } | null, today: IsoDate, sentOn: IsoDate | null): Notice | null {
  if (!limit || limit.today.leftTodayMinor >= 0 || sentOn === today) return null;
  return { title: "Daily spend limit passed", body: "You’ve spent more than today’s limit. Open FinCreador to see where it went." };
}
