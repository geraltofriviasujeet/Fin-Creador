import { type IsoDate, addDays, ceilToWholeMinor, floorToWholeMinor, formatMoney } from "@fin-creador/domain"
import { PAYMENT_MODES, type PaymentModeValue } from "@fin-creador/schemas"
import { ALL_TIME_RANGE, type Lookup } from "./filters"
import type { EntryType, LedgerItem } from "./types"

// Text for entries, shared by web and mobile so both say exactly the same thing.

export const TYPE_NOUN: Record<EntryType, string> = { expense: "expense", income: "income", transfer: "transfer", refund: "refund" }

export function entryTitle(entry: LedgerItem, lookup: Lookup): string {
  if (entry.note) return entry.note
  if (entry.type === "transfer") return "Transfer"
  return (entry.categoryId && lookup.categories.get(entry.categoryId)?.name) || "Entry"
}

export function accountName(id: string | null, lookup: Lookup): string {
  const a = id ? lookup.accounts.get(id) : undefined
  return a ? `${a.label}${a.archived ? " (archived)" : ""}` : "Unknown account"
}

/**
 * An entry posted by Money lent (lending, money back, "won't get it back"): it changes only
 * from Money lent on Loans & Liabilities (the database refuses other edits, FC068).
 */
export function isLentEntry(entry: Pick<LedgerItem, "accountId" | "counterAccountId">, lookup: Lookup): boolean {
  const lent = (id: string | null) => Boolean(id && lookup.accounts.get(id)?.lent)
  return lent(entry.accountId) || lent(entry.counterAccountId)
}

/** A buy or sell posted by Investments (14.8b): it changes only from Investments (FC082 elsewhere). */
export function isInvestmentEntry(entry: Pick<LedgerItem, "accountId" | "counterAccountId">, lookup: Lookup): boolean {
  const investment = (id: string | null) => Boolean(id && lookup.accounts.get(id)?.investment)
  return investment(entry.accountId) || investment(entry.counterAccountId)
}

export const paymentModeLabel = (mode: PaymentModeValue | null) => PAYMENT_MODES.find((m) => m.value === mode)?.label ?? null

/** "UPI · Savings ··1234", "Cash", or "Savings ··1234 → Cash". */
export function accountChipText(entry: LedgerItem, lookup: Lookup): string {
  if (entry.type === "transfer") return `${accountName(entry.accountId, lookup)} → ${accountName(entry.counterAccountId, lookup)}`
  const mode = paymentModeLabel(entry.paymentMode)
  return [mode, accountName(entry.accountId, lookup)].filter(Boolean).join(" · ")
}

/** Category (or "Transfer") for the subtitle; a refund says so before its category. */
export function entryKindLabel(entry: LedgerItem, lookup: Lookup): string {
  if (entry.type === "transfer") return "Transfer"
  const category = entry.categoryId ? lookup.categories.get(entry.categoryId) : undefined
  const name = category ? `${category.name}${category.archived ? " (archived)" : ""}` : "Uncategorised"
  return entry.type === "refund" ? `Refund · ${name}` : name
}

/** −₹2,480 for expenses, +₹95,000 for income and refunds, ₹5,000 for transfers (they move, not earn or spend). */
export function signedAmount(entry: Pick<LedgerItem, "type" | "amountMinor" | "currency">): string {
  if (entry.type === "transfer") return formatMoney(entry.amountMinor, { currency: entry.currency })
  return formatMoney(entry.type === "expense" ? -entry.amountMinor : entry.amountMinor, { currency: entry.currency, signed: true })
}

/**
 * signedAmount in whole units, for summary lists such as the Upcoming card. Money out
 * (expenses, transfers) rounds up and money in rounds down, so an amount to pay is never
 * understated and income never overstated; a bill shows the same figure as on Coming up
 * (billDisplayMinor). Display only: what is saved stays exact.
 */
export function signedAmountWhole(entry: Pick<LedgerItem, "type" | "amountMinor" | "currency">): string {
  const moneyIn = entry.type === "income" || entry.type === "refund"
  const amountMinor = (moneyIn ? floorToWholeMinor : ceilToWholeMinor)(entry.amountMinor, entry.currency)
  return signedAmount({ ...entry, amountMinor })
}

export const money = (minor: number, currency: string) => formatMoney(minor, { currency })

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

// Calendar dates without Intl (Hermes on mobile has limited Intl) and without time zones.
function parts(date: IsoDate) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number]
  return { y, m, d, weekday: WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]! }
}

/** "16 Oct 2026". */
export function fullDate(date: IsoDate): string {
  const { y, m, d } = parts(date)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** "Nov 2026"; just "Nov" when `today` is given and in the same year. */
export function monthLabel(date: IsoDate, today?: IsoDate): string {
  const { y, m } = parts(date)
  return today !== undefined && date.slice(0, 4) === today.slice(0, 4) ? MONTHS[m - 1]! : `${MONTHS[m - 1]} ${y}`
}

/** "Today", "Yesterday" or "Thu, 16 Oct" (with the year when it isn't this year). */
export function dayHeading(date: IsoDate, today: IsoDate): string {
  if (date === today) return "Today"
  if (date === addDays(today, -1)) return "Yesterday"
  const { y, m, d, weekday } = parts(date)
  const label = `${weekday}, ${d} ${MONTHS[m - 1]}`
  return date.slice(0, 4) === today.slice(0, 4) ? label : `${label} ${y}`
}

export function rangeText(range: { start: IsoDate; end: IsoDate }): string {
  if (range.start === ALL_TIME_RANGE.start && range.end === ALL_TIME_RANGE.end) return "All dates"
  return `${fullDate(range.start)} – ${fullDate(range.end)}`
}
