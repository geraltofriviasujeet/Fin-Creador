import { type IsoDate, type SipState, type SipStatus, nextSipDate, sipDueDates, sipStatus } from "@fin-creador/domain"
import { firstFieldErrors, sipFormSchema } from "@fin-creador/schemas"
import { TODAY_UNAVAILABLE, type UserClient, userToday } from "../income/client"
import type { WriteResult } from "../income/types"
import type { FormInput } from "../income/writers"
import { ledgerErrorMessage } from "../ledger-errors"

// SIPs on mutual funds (14.8c), shared by web and mobile. An SIP never posts by itself: each
// instalment is due on its date (missed ones stay due) until it is recorded, a purchase with the
// SIP's link (saveHolding with sipId and sipDate), or skipped. Every write runs as the signed-in
// user; migration 20261209120000 checks it all again.

export type SipRow = {
  id: string
  instrumentId: string
  amountMinor: number
  dayOfMonth: number
  startDate: IsoDate
  endDate: IsoDate | null
  /** Paid from; null = "Don't take from any account". */
  accountId: string | null
  pausedOn: IsoDate | null
  createdAt: string
}

export type SipSkipRow = { id: string; sipId: string; occurrenceDate: IsoDate; reason: string | null }

/** An instalment recorded: the purchase's SIP link. */
export type SipRecorded = { sipId: string; sipDate: IsoDate }

export type SipData = { sips: SipRow[]; skips: SipSkipRow[]; recorded: SipRecorded[] }

/** Home's SIPs: the data and each SIP's fund name, by SIP id. */
export type HomeSipData = SipData & { fundNames: ReadonlyMap<string, string> }

export type SipItem = SipRow & {
  status: SipStatus
  /** Instalments due now (missed ones included), oldest first. */
  due: IsoDate[]
  /** The next instalment after today, or null (paused or ended). */
  next: IsoDate | null
  /** The latest skip that can be undone, if any. */
  lastSkip: SipSkipRow | null
}

export const SIP_COLUMNS = "id, instrument_id, amount_minor, day_of_month, start_date, end_date, account_id, paused_on, created_at"

type SipDbRow = {
  id: string
  instrument_id: string
  amount_minor: number
  day_of_month: number
  start_date: string
  end_date: string | null
  account_id: string | null
  paused_on: string | null
  created_at: string
}

export const toSipRow = (r: SipDbRow): SipRow => ({
  id: r.id,
  instrumentId: r.instrument_id,
  amountMinor: r.amount_minor,
  dayOfMonth: r.day_of_month,
  startDate: r.start_date,
  endDate: r.end_date,
  accountId: r.account_id,
  pausedOn: r.paused_on,
  createdAt: r.created_at,
})

export const toSipSkip = (r: { id: string; sip_id: string; occurrence_date: string; reason: string | null }): SipSkipRow => ({
  id: r.id,
  sipId: r.sip_id,
  occurrenceDate: r.occurrence_date,
  reason: r.reason,
})

/** The SIP with what was recorded or skipped: the domain's input. */
export function sipState(sip: SipRow, data: Pick<SipData, "skips" | "recorded">): SipState {
  const handled = new Set<IsoDate>()
  for (const r of data.recorded) if (r.sipId === sip.id) handled.add(r.sipDate)
  for (const s of data.skips) if (s.sipId === sip.id) handled.add(s.occurrenceDate)
  return { dayOfMonth: sip.dayOfMonth, startDate: sip.startDate, endDate: sip.endDate, pausedOn: sip.pausedOn, handled }
}

/** "SIP due" (an instalment to record or skip), "Active", "Paused" or "Stopped" (ended). */
export type SipStatusLabel = "SIP due" | "Active" | "Paused" | "Stopped"

export function sipStatusLabel(sip: Pick<SipItem, "status" | "due">): SipStatusLabel {
  if (sip.due.length > 0) return "SIP due"
  return sip.status === "ended" ? "Stopped" : sip.status === "paused" ? "Paused" : "Active"
}

/** Every SIP, stopped ones too, oldest first. */
export function sipItems(data: SipData, today: IsoDate): SipItem[] {
  return data.sips
    .map((sip) => {
      const state = sipState(sip, data)
      const status = sipStatus(state, today)
      const next = status === "running" ? nextSipDate(sip, nextDay(today)) : null
      const skips = data.skips.filter((s) => s.sipId === sip.id).sort((a, b) => b.occurrenceDate.localeCompare(a.occurrenceDate))
      return { ...sip, status, due: sipDueDates(state, today), next, lastSkip: skips[0] ?? null }
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

function nextDay(date: IsoDate): IsoDate {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** SIPs, skips and the instalments recorded (RLS: the signed-in user's own), for Home. Null when a read fails. */
export async function loadSipData(supabase: UserClient): Promise<HomeSipData | null> {
  const [sips, skips, recorded] = await Promise.all([
    supabase.from("investment_sips").select(`${SIP_COLUMNS}, instruments (name)`),
    supabase.from("investment_sip_skips").select("id, sip_id, occurrence_date, reason"),
    supabase.from("investments").select("sip_id, sip_date").not("sip_id", "is", null),
  ])
  if (sips.error || skips.error || recorded.error || !sips.data || !skips.data || !recorded.data) return null
  return {
    sips: sips.data.map(toSipRow),
    fundNames: new Map(sips.data.map((r) => [r.id, r.instruments?.name ?? "Mutual fund"])),
    skips: skips.data.map(toSipSkip),
    recorded: recorded.data.flatMap((r) => (r.sip_id && r.sip_date ? [{ sipId: r.sip_id, sipDate: r.sip_date }] : [])),
  }
}

// ---- Writes -----------------------------------------------------------------------------

const FIX_FIELDS = "Please fix the highlighted fields."
const SIGNED_OUT = "Your session has ended. Please sign in again."
const NOT_FOUND = "We couldn't find that SIP. Reload and try again."

export type SipWriteResult = (WriteResult & { status: "error" }) | { status: "success"; message: string; sipId: string }

const SIP_ERRORS: Record<string, { message: string; field?: string }> = {
  FC001: { message: "This account is archived. Choose another account.", field: "accountId" },
  FC002: { message: "Investments are in INR. Choose an INR account.", field: "accountId" },
  FC003: { message: "The date can't be in the future." },
  FC008: { message: NOT_FOUND },
  FC010: { message: "We couldn't find that account. Choose another.", field: "accountId" },
  FC022: { message: "The end date is before an instalment already recorded or skipped.", field: "endDate" },
  FC038: { message: "Choose a bank, cash or other account.", field: "accountId" },
  FC083: { message: "An SIP is only for a mutual fund." },
  FC084: { message: "The first instalment can't be before today.", field: "startDate" },
  FC085: { message: "This instalment isn't due. Reload and try again." },
  FC086: { message: "This instalment is already recorded." },
}

/** An SIP database error as a message (on its field when there is one). Used by saveHolding too. */
export function sipDbError(error: { code?: string; message?: string }): WriteResult & { status: "error" } {
  const own = error.code ? SIP_ERRORS[error.code] : undefined
  const m = own ?? ledgerErrorMessage(error)
  return m.field ? { status: "error", message: FIX_FIELDS, fieldErrors: { [m.field]: m.message } } : { status: "error", message: m.message }
}

/** Sets up an SIP (no `sipId`; once per request key) or edits one (amount, end date, account). */
export async function saveSip(supabase: UserClient, input: FormInput): Promise<SipWriteResult> {
  const day = await userToday(supabase)
  if (!day.ok) return { status: "error", message: day.reason === "unauthenticated" ? SIGNED_OUT : TODAY_UNAVAILABLE }
  const parsed = sipFormSchema({ today: day.today }).safeParse(input)
  if (!parsed.success) return { status: "error", message: FIX_FIELDS, fieldErrors: firstFieldErrors(parsed.error) }
  const v = parsed.data
  const fields = { amount_minor: v.amountMinor, end_date: v.endDate, account_id: v.accountId }

  if (v.sipId) {
    const { data, error } = await supabase.from("investment_sips").update(fields).eq("id", v.sipId).select("id")
    if (error) return sipDbError(error)
    if (!data?.length) return { status: "error", message: NOT_FOUND }
    return { status: "success", message: "SIP saved.", sipId: v.sipId }
  }
  const { data, error } = await supabase
    .from("investment_sips")
    .insert({ ...fields, instrument_id: v.instrumentId!, day_of_month: v.dayOfMonth!, start_date: v.startDate!, idempotency_key: v.idempotencyKey! })
    .select("id")
    .single()
  if (error?.code === "23505" && (error.message ?? "").includes("investment_sips_idempotency_unique")) {
    const { data: first } = await supabase.from("investment_sips").select("id").eq("idempotency_key", v.idempotencyKey!).maybeSingle()
    if (first) return { status: "success", message: "SIP set up.", sipId: first.id }
  }
  if (error || !data) return sipDbError(error ?? {})
  return { status: "success", message: "SIP set up.", sipId: data.id }
}

/** Pause (the database stamps today) or resume (instalments that fell while paused are skipped). */
export async function setSipPaused(supabase: UserClient, input: { sipId: string; paused: boolean }): Promise<WriteResult> {
  const { data, error } = await supabase
    .from("investment_sips")
    // Any date marks a pause: the database replaces it with the person's today.
    .update({ paused_on: input.paused ? "1970-01-01" : null })
    .eq("id", input.sipId)
    .select("id")
  if (error) return sipDbError(error)
  if (!data?.length) return { status: "error", message: NOT_FOUND }
  return { status: "success", message: input.paused ? "SIP paused." : "SIP resumed." }
}

/** Stop: it ends today (missed instalments stay due); with no instalment recorded yet it is deleted. */
export async function stopSip(supabase: UserClient, input: { sipId: string }): Promise<WriteResult> {
  const { data, error } = await supabase.rpc("stop_investment_sip", { p_id: input.sipId })
  if (error) return sipDbError(error)
  return { status: "success", message: data === "deleted" ? "SIP removed." : "SIP stopped." }
}

/** Skips one due instalment (once per request key). */
export async function skipSipInstalment(supabase: UserClient, input: { sipId: string; date: string; idempotencyKey: string }): Promise<WriteResult> {
  const { error } = await supabase
    .from("investment_sip_skips")
    .insert({ sip_id: input.sipId, occurrence_date: input.date, idempotency_key: input.idempotencyKey })
  if (error?.code === "23505") return { status: "success", message: "Instalment skipped." }
  if (error) return sipDbError(error)
  return { status: "success", message: "Instalment skipped." }
}

/** Undoes a skip: the instalment is due again. */
export async function undoSipSkip(supabase: UserClient, input: { skipId: string }): Promise<WriteResult> {
  const { data, error } = await supabase.from("investment_sip_skips").delete().eq("id", input.skipId).select("id")
  if (error) return sipDbError(error)
  if (!data?.length) return { status: "error", message: "We couldn't find that skip. Reload and try again." }
  return { status: "success", message: "Skip undone: the instalment is due again." }
}

// ---- Words (web and phone) --------------------------------------------------------------

const ordinal = (n: number) => {
  const tens = n % 100
  if (tens >= 11 && tens <= 13) return `${n}th`
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`
}

/** "On the 5th"; days 29 to 31 add "(or the month's last day)". */
export const sipDayText = (day: number) => `On the ${ordinal(day)}${day >= 29 ? " (or the month's last day)" : ""}`
