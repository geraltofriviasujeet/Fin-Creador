import { type IsoDate, type Reminder, addDays, dueReminders } from "@fin-creador/domain"
import type { Lending } from "./load"

// What Money lent shows beside the figures (web PR; the phone in 13c PR 4): the Due soon /
// Overdue tag, the bell's reminders and Coming up's "Due back" rows. Only open lendings with an
// expected return date take part; a return date is money coming in, never a bill, so none of
// this is subtracted from Safe to spend (decisions log 2026-11-29 "Money lent").

/** "Due soon": the return date is within this many days (1 to 7 days ahead); today is "Due today". */
export const LENDING_DUE_SOON_DAYS = 7

export type LendingTag = "overdue" | "due_today" | "due_soon"

/** "Due today" as bills say it; "Due soon" only for 1 to 7 days ahead. */
export const LENDING_TAG_LABEL: Record<LendingTag, string> = { overdue: "Overdue", due_today: "Due today", due_soon: "Due soon" }

/** Overdue after the return date; Due today on it; Due soon 1 to 7 days before it; otherwise none. */
export function lendingTag(l: Pick<Lending, "status" | "expectedOn">, today: IsoDate): LendingTag | null {
  if (l.status !== "open" || !l.expectedOn) return null
  if (l.expectedOn < today) return "overdue"
  if (l.expectedOn === today) return "due_today"
  return l.expectedOn <= addDays(today, LENDING_DUE_SOON_DAYS) ? "due_soon" : null
}

type LendingDue = { id: string; dueDate: IsoDate; status: "pending"; plannedOn: null; amountDueMinor: number; lending: Lending }

/** The bell and Due soon: open lendings due back today or tomorrow, or overdue (as other dues). */
export function lendingReminders(lendings: readonly Lending[], today: IsoDate): Reminder<LendingDue>[] {
  const items: LendingDue[] = lendings.flatMap((l) =>
    l.status === "open" && l.expectedOn && l.owedMinor > 0
      ? [{ id: `lent-${l.id}`, dueDate: l.expectedOn, status: "pending" as const, plannedOn: null, amountDueMinor: l.owedMinor, lending: l }]
      : [],
  )
  return dueReminders(items, today)
}

/** A "Due back" row on Coming up: money expected back, shown, never subtracted. */
export type DueBack = {
  lendingId: string
  person: string
  expectedOn: IsoDate
  owedMinor: number
  currency: string
  overdue: boolean
}

/** Open lendings expected back by `until` (overdue ones included), oldest first. */
export function dueBack(lendings: readonly Lending[], today: IsoDate, until: IsoDate): DueBack[] {
  return lendings
    .filter((l) => l.status === "open" && l.owedMinor > 0 && l.expectedOn !== null && l.expectedOn <= until)
    .map((l) => ({ lendingId: l.id, person: l.person, expectedOn: l.expectedOn!, owedMinor: l.owedMinor, currency: l.currency, overdue: l.expectedOn! < today }))
    .sort((a, b) => a.expectedOn.localeCompare(b.expectedOn) || a.person.localeCompare(b.person))
}
