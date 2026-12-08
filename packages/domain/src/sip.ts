// SIPs on mutual funds (14.8c). An instalment falls on the SIP's day of the month, or on the
// month's last day when the month is shorter, from the start date to the end date (inclusive).
// The database copy is sip_is_occurrence (migration 20261209120000); sip.test.ts keeps them in
// step. Nothing posts by itself: an instalment is due from its date until it is recorded or skipped.
import { type IsoDate, addDays, daysInMonth, parseIsoDate } from "./dates";

export interface SipSchedule {
  /** 1 to 31. */
  dayOfMonth: number;
  startDate: IsoDate;
  endDate: IsoDate | null;
}

export interface SipState extends SipSchedule {
  /** Paused since this date: instalments on or after it are not due. */
  pausedOn: IsoDate | null;
  /** Instalment dates recorded (a purchase) or skipped. */
  handled: ReadonlySet<IsoDate>;
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** The instalment date in a given month (the day, or the month's last day when shorter). */
export function sipDateInMonth(dayOfMonth: number, year: number, month: number): IsoDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(Math.min(dayOfMonth, daysInMonth(year, month)))}`;
}

export function isSipDate(s: SipSchedule, date: IsoDate): boolean {
  const d = parseIsoDate(date);
  if (!d || !Number.isInteger(s.dayOfMonth) || s.dayOfMonth < 1 || s.dayOfMonth > 31) return false;
  if (date < s.startDate || (s.endDate !== null && date > s.endDate)) return false;
  return sipDateInMonth(s.dayOfMonth, d.year, d.month) === date;
}

/** Instalment dates from `from` to `to` (inclusive), oldest first. */
export function sipDatesBetween(s: SipSchedule, from: IsoDate, to: IsoDate): IsoDate[] {
  const lo = from > s.startDate ? from : s.startDate;
  const hi = s.endDate !== null && s.endDate < to ? s.endDate : to;
  const a = parseIsoDate(lo);
  const b = parseIsoDate(hi);
  if (!a || !b || lo > hi) return [];
  const out: IsoDate[] = [];
  for (let y = a.year, m = a.month; y < b.year || (y === b.year && m <= b.month); m === 12 ? ((m = 1), y++) : m++) {
    const date = sipDateInMonth(s.dayOfMonth, y, m);
    if (date >= lo && date <= hi) out.push(date);
  }
  return out;
}

/** The first instalment date on or after `date`, or null when the SIP has ended by then. */
export function nextSipDate(s: SipSchedule, date: IsoDate): IsoDate | null {
  if (!parseIsoDate(date)) return null;
  const from = date > s.startDate ? date : s.startDate;
  // Within 62 days there is always one: the day exists, or clamps, in every month.
  return sipDatesBetween(s, from, addDays(from, 62))[0] ?? null;
}

/**
 * Instalments due now: every date from the start to today not recorded or skipped, and not on or
 * after the pause. Missed ones stay due until handled (owner, 2026-12-08). Oldest first.
 */
export function sipDueDates(s: SipState, today: IsoDate): IsoDate[] {
  return sipDatesBetween(s, s.startDate, today).filter((d) => !s.handled.has(d) && (s.pausedOn === null || d < s.pausedOn));
}

/** Instalments after today through `until` (inclusive): none while paused. */
export function sipUpcomingDates(s: SipState, today: IsoDate, until: IsoDate): IsoDate[] {
  if (s.pausedOn !== null || !parseIsoDate(today)) return [];
  return sipDatesBetween(s, today, until).filter((d) => d > today && !s.handled.has(d));
}

export type SipStatus = "running" | "paused" | "ended";

/** Ended: its end date has come and nothing is left due. A stopped SIP with a missed instalment is not ended until it is handled. */
export function sipStatus(s: SipState, today: IsoDate): SipStatus {
  if (s.endDate !== null && s.endDate <= today && sipDueDates(s, today).length === 0) return "ended";
  return s.pausedOn !== null ? "paused" : "running";
}
