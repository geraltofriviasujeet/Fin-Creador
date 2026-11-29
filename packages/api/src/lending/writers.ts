import { MONEY_ACCOUNT_KINDS } from "@fin-creador/domain"
import {
  type PayingAccount,
  firstFieldErrors,
  lendFormSchema,
  lendingDetailsFormSchema,
  lendingMoneyFormSchema,
  lentReceiptFormSchema,
} from "@fin-creador/schemas"
import { TODAY_UNAVAILABLE, type UserClient, userToday } from "../income/client"
import type { WriteResult } from "../income/types"
import type { FormInput } from "../income/writers"
import { accountBalances } from "../loans/writers"
import { type LendingErrorContext, lendingErrorMessage } from "./errors"

// Writes for Money lent, shared by web and mobile. They run as the signed-in user through the
// functions of migration 20261129120000_money_lent.sql (RLS and grants apply; the database
// refuses any direct write). Every save carries a request key, so a retry never saves twice.

const FIX_FIELDS = "Please fix the highlighted fields."
const SIGNED_OUT = "Your session has ended. Please sign in again."
const UNAVAILABLE = "We couldn't load your accounts. Check your connection and try again."
const NOT_FOUND = "We couldn't find that entry. Reload and try again."

export type LendingWriteError = WriteResult & {
  status: "error"
  /** FC035 or the form's own check: the account is short; offer "Lend anyway". */
  shortfallMinor?: number
}
export type LendingWriteResult = LendingWriteError | { status: "success"; message: string; id: string }

function dbError(error: { code?: string; message?: string; details?: string | null }, ctx: LendingErrorContext = {}): LendingWriteError {
  const m = lendingErrorMessage(error, ctx)
  const base: LendingWriteError = m.field ? { status: "error", message: FIX_FIELDS, fieldErrors: { [m.field]: m.message } } : { status: "error", message: m.message }
  return m.shortfallMinor ? { ...base, shortfallMinor: m.shortfallMinor } : base
}

function formError(error: Parameters<typeof firstFieldErrors>[0]): LendingWriteError {
  const result: LendingWriteError = { status: "error", message: FIX_FIELDS, fieldErrors: firstFieldErrors(error) }
  const issue = error.issues.find((i) => i.path[0] === "accountId")
  const shortfallMinor = (issue as { params?: { shortfallMinor?: unknown } } | undefined)?.params?.shortfallMinor
  return typeof shortfallMinor === "number" ? { ...result, shortfallMinor } : result
}

export type LendContext = {
  today: string
  currency: string
  /** Active bank, cash and other accounts with balances (never a lent, card or loan account). */
  accounts: PayingAccount[]
}

/** Today, the profile currency and the accounts money can be lent from or received into. */
export async function loadLendContext(supabase: UserClient): Promise<{ ok: true; data: LendContext } | { ok: false; message: string }> {
  const day = await userToday(supabase)
  if (!day.ok) return { ok: false, message: day.reason === "unauthenticated" ? SIGNED_OUT : TODAY_UNAVAILABLE }
  const [profile, accounts] = await Promise.all([
    supabase.from("profiles").select("currency").eq("id", day.userId).maybeSingle(),
    supabase
      .from("accounts")
      .select("id, name, currency, opening_balance_date")
      .in("kind", [...MONEY_ACCOUNT_KINDS])
      .is("archived_at", null)
      .order("created_at"),
  ])
  if (profile.error || !profile.data || accounts.error) return { ok: false, message: UNAVAILABLE }
  const balances = await accountBalances(supabase, accounts.data.map((a) => a.id))
  if (!balances) return { ok: false, message: UNAVAILABLE }
  return {
    ok: true,
    data: {
      today: day.today,
      currency: profile.data.currency,
      accounts: accounts.data.map((a) => ({
        id: a.id,
        name: a.name,
        currency: a.currency,
        balanceMinor: balances.get(a.id) ?? 0,
        openingBalanceDate: a.opening_balance_date,
      })),
    },
  }
}

/** Lends money from a bank, cash or other account (not an expense). */
export async function lendMoney(supabase: UserClient, input: FormInput): Promise<LendingWriteResult> {
  const ctx = await loadLendContext(supabase)
  if (!ctx.ok) return { status: "error", message: ctx.message }
  const parsed = lendFormSchema(ctx.data).safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const p = parsed.data
  const { data, error } = await supabase.rpc("lend_money", {
    p_idempotency_key: p.idempotencyKey,
    p_person: p.person,
    p_amount_minor: p.amountMinor,
    p_from_account_id: p.accountId,
    p_lent_on: p.lentOn,
    p_expected_on: p.expectedOn ?? undefined,
    p_note: p.note ?? undefined,
    p_allow_shortfall: p.allowShortfall,
  })
  if (error || !data) {
    return dbError(error ?? {}, { currency: ctx.data.currency, accountName: ctx.data.accounts.find((a) => a.id === p.accountId)?.name, dateField: "lentOn" })
  }
  return { status: "success", message: "Money lent saved.", id: data.id }
}

type LendingRow = {
  lendingId: string
  person: string
  lentOn: string
  lentMinor: number
  fromAccountId: string
  expectedOn: string | null
  receivedMinor: number
  owedMinor: number
  firstBackOn: string | null
}

async function lendingRow(supabase: UserClient, lendingId: string): Promise<{ ok: true; row: LendingRow } | { ok: false; message: string }> {
  const [progress, events] = await Promise.all([
    supabase
      .from("lending_progress")
      .select("lending_id, person, lent_on, lent_minor, from_account_id, expected_on, received_minor, owed_minor")
      .eq("lending_id", lendingId)
      .maybeSingle(),
    supabase.from("lending_events").select("transaction_id").eq("lending_id", lendingId).is("voided_at", null),
  ])
  if (progress.error || events.error) return { ok: false, message: UNAVAILABLE }
  const p = progress.data
  if (!p || !p.lending_id || !p.person || !p.lent_on || !p.from_account_id || p.lent_minor === null || p.owed_minor === null) {
    return { ok: false, message: NOT_FOUND }
  }
  let firstBackOn: string | null = null
  if (events.data.length) {
    const txs = await supabase.from("transactions").select("occurred_on").in("id", events.data.map((e) => e.transaction_id))
    if (txs.error) return { ok: false, message: UNAVAILABLE }
    firstBackOn = txs.data.map((t) => t.occurred_on).sort()[0] ?? null
  }
  return {
    ok: true,
    row: {
      lendingId: p.lending_id,
      person: p.person,
      lentOn: p.lent_on,
      lentMinor: p.lent_minor,
      fromAccountId: p.from_account_id,
      expectedOn: p.expected_on,
      receivedMinor: p.received_minor ?? 0,
      owedMinor: p.owed_minor,
      firstBackOn,
    },
  }
}

/** Changes the person, the note and the expected return date. */
export async function updateLending(supabase: UserClient, input: FormInput): Promise<LendingWriteResult> {
  const day = await userToday(supabase)
  if (!day.ok) return { status: "error", message: day.reason === "unauthenticated" ? SIGNED_OUT : TODAY_UNAVAILABLE }
  const row = await lendingRow(supabase, input.lendingId ?? "")
  if (!row.ok) return { status: "error", message: row.message }
  const parsed = lendingDetailsFormSchema({ today: day.today, lentOn: row.row.lentOn, currentExpectedOn: row.row.expectedOn }).safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const p = parsed.data
  const { data, error } = await supabase.rpc("update_lending", {
    p_lending_id: p.lendingId,
    p_person: p.person,
    p_expected_on: p.expectedOn ?? undefined,
    p_note: p.note ?? undefined,
  })
  if (error || !data) return dbError(error ?? {})
  return { status: "success", message: "Saved.", id: data.id }
}

/** Changes the amount, the date or the account the money came from (the entry is replaced). */
export async function editLendingMoney(supabase: UserClient, input: FormInput): Promise<LendingWriteResult> {
  const [ctx, row] = await Promise.all([loadLendContext(supabase), lendingRow(supabase, input.lendingId ?? "")])
  if (!ctx.ok) return { status: "error", message: ctx.message }
  if (!row.ok) return { status: "error", message: row.message }
  const r = row.row
  const parsed = lendingMoneyFormSchema({
    ...ctx.data,
    receivedMinor: r.receivedMinor,
    firstBackOn: r.firstBackOn,
    expectedOn: r.expectedOn,
    old: { accountId: r.fromAccountId, amountMinor: r.lentMinor },
  }).safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const p = parsed.data
  const { data, error } = await supabase.rpc("edit_lending_money", {
    p_lending_id: p.lendingId,
    p_idempotency_key: p.idempotencyKey,
    p_amount_minor: p.amountMinor,
    p_from_account_id: p.accountId,
    p_lent_on: p.lentOn,
    p_allow_shortfall: p.allowShortfall,
  })
  if (error || !data) {
    return dbError(error ?? {}, { currency: ctx.data.currency, accountName: ctx.data.accounts.find((a) => a.id === p.accountId)?.name, dateField: "lentOn" })
  }
  return { status: "success", message: "Saved.", id: data.id }
}

/**
 * One Edit for a lending (web dialog and phone sheet): the person, note and return date, and the
 * amount, date or account. Only the parts that changed are saved; the money part goes first,
 * unless the new lent date is after the current return date (then the new return date first).
 */
export async function editLending(supabase: UserClient, input: FormInput): Promise<LendingWriteResult> {
  const steps = [
    input.changeMoney === "true" ? () => editLendingMoney(supabase, input) : null,
    input.changeDetails === "true" ? () => updateLending(supabase, input) : null,
  ].filter((s) => s !== null)
  if (input.currentExpectedOn && (input.lentOn ?? "") > input.currentExpectedOn) steps.reverse()
  let result: LendingWriteResult = { status: "error", message: "Nothing has changed." }
  for (const step of steps) {
    result = await step()
    if (result.status !== "success") break
  }
  return result
}

/**
 * Money back, part or full, into a bank, cash or other account (not income). "Mark settled"
 * sends the rest; the lending turns settled once nothing is owed.
 */
export async function receiveLentMoney(supabase: UserClient, input: FormInput): Promise<LendingWriteResult> {
  const [ctx, row] = await Promise.all([loadLendContext(supabase), lendingRow(supabase, input.lendingId ?? "")])
  if (!ctx.ok) return { status: "error", message: ctx.message }
  if (!row.ok) return { status: "error", message: row.message }
  const parsed = lentReceiptFormSchema({ ...ctx.data, lentOn: row.row.lentOn, owedMinor: row.row.owedMinor }).safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const p = parsed.data
  const { data, error } = await supabase.rpc("receive_lent_money", {
    p_lending_id: row.row.lendingId,
    p_idempotency_key: p.idempotencyKey,
    p_account_id: p.accountId,
    p_received_on: p.receivedOn,
    p_amount_minor: p.amountMinor,
  })
  if (error || !data) return dbError(error ?? {}, { currency: ctx.data.currency, dateField: "receivedOn" })
  return {
    status: "success",
    message: p.amountMinor === row.row.owedMinor ? `Settled: ${row.row.person} has paid it all back.` : "Money back saved.",
    id: data.id,
  }
}

/** Corrects money received (the entry is replaced). */
export async function editLentReceipt(supabase: UserClient, input: FormInput): Promise<LendingWriteResult> {
  const { data: event, error: eventError } = await supabase
    .from("lending_events")
    .select("id, lending_id, transaction_id")
    .eq("id", input.eventId ?? "")
    .eq("kind", "received")
    .is("voided_at", null)
    .maybeSingle()
  if (eventError) return { status: "error", message: UNAVAILABLE }
  if (!event) return { status: "error", message: NOT_FOUND }
  const [ctx, row, tx] = await Promise.all([
    loadLendContext(supabase),
    lendingRow(supabase, event.lending_id),
    supabase.from("transactions").select("amount_minor").eq("id", event.transaction_id).maybeSingle(),
  ])
  if (!ctx.ok) return { status: "error", message: ctx.message }
  if (!row.ok) return { status: "error", message: row.message }
  if (tx.error || !tx.data) return { status: "error", message: UNAVAILABLE }
  const parsed = lentReceiptFormSchema({ ...ctx.data, lentOn: row.row.lentOn, owedMinor: row.row.owedMinor + tx.data.amount_minor }).safeParse(input)
  if (!parsed.success) return formError(parsed.error)
  const p = parsed.data
  const { data, error } = await supabase.rpc("edit_lent_receipt", {
    p_event_id: event.id,
    p_idempotency_key: p.idempotencyKey,
    p_account_id: p.accountId,
    p_received_on: p.receivedOn,
    p_amount_minor: p.amountMinor,
  })
  if (error || !data) return dbError(error ?? {}, { currency: ctx.data.currency, dateField: "receivedOn" })
  return { status: "success", message: "Saved.", id: data.id }
}

/** "Won't get it back": everything still owed becomes an expense, "Money not returned", today. */
export async function writeOffLending(supabase: UserClient, input: { lendingId: string; idempotencyKey: string }): Promise<LendingWriteResult> {
  const { data, error } = await supabase.rpc("write_off_lending", { p_lending_id: input.lendingId, p_idempotency_key: input.idempotencyKey })
  if (error || !data) return dbError(error ?? {})
  return { status: "success", message: "Marked \"won't get it back\". It now counts as spending.", id: data.id }
}

/** Removes money received, or undoes "won't get it back" (one tap), with its entry. */
export async function voidLendingEvent(
  supabase: UserClient,
  input: { eventId: string; idempotencyKey: string; reason?: string; kind: "received" | "written_off" },
): Promise<LendingWriteResult> {
  const { data, error } = await supabase.rpc("void_lending_event", {
    p_event_id: input.eventId,
    p_idempotency_key: input.idempotencyKey,
    p_reason: input.reason?.trim() || undefined,
  })
  if (error || !data) return dbError(error ?? {})
  return { status: "success", message: input.kind === "written_off" ? "Undone: it's owed to you again." : "Money back removed.", id: data.id }
}

/** Removes a lending entered by mistake (only with nothing received or written off): the money is back in its account. */
export async function removeLending(supabase: UserClient, input: { lendingId: string; idempotencyKey: string; reason?: string }): Promise<LendingWriteResult> {
  const { data, error } = await supabase.rpc("remove_lending", {
    p_lending_id: input.lendingId,
    p_idempotency_key: input.idempotencyKey,
    p_reason: input.reason?.trim() || undefined,
  })
  if (error || !data) return dbError(error ?? {})
  return { status: "success", message: "Removed.", id: data.id }
}
