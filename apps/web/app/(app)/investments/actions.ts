"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import {
  type FormInput,
  type InstrumentSearch,
  type WriteResult,
  deleteFixedDeposit,
  deleteHolding,
  deleteSale,
  saveFixedDeposit,
  saveHolding,
  saveSale,
  searchInstruments,
  searchSipFunds,
  setFixedDepositArchived,
  setHoldingArchived,
  saveSip,
  setSipPaused,
  skipSipInstalment,
  stopSip,
  undoSipSkip,
} from "@fin-creador/api"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

// Thin wrappers around the shared holding and fixed-deposit writers in packages/api. They run
// as the signed-in user (RLS); the shared code validates every input and the database checks
// it again.

async function client() {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) redirect("/sign-in?next=%2Finvestments")
  return supabase
}

/** Only the known fields, as strings (server actions take any value a client sends). */
function fields(input: unknown, names: readonly string[]): FormInput {
  const record = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {}
  return Object.fromEntries(names.map((n) => [n, typeof record[n] === "string" ? (record[n] as string) : ""]))
}

function refreshed<R extends { status: "success" | "error" }>(result: R): R {
  if (result.status === "success") {
    revalidatePath("/investments")
    revalidatePath("/")
  }
  return result
}

const HOLDING_FIELDS = ["holdingId", "instrumentId", "units", "buyPrice", "buyDate", "idempotencyKey", "entry", "amount", "accountId", "sipId", "sipDate"] as const

export async function saveHoldingAction(input: unknown): Promise<WriteResult> {
  return refreshed(await saveHolding(await client(), fields(input, HOLDING_FIELDS)))
}

const holdingRef = z.object({ holdingId: z.uuid(), archived: z.boolean() })

export async function setHoldingArchivedAction(input: unknown): Promise<WriteResult> {
  const r = holdingRef.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that holding." }
  return refreshed(await setHoldingArchived(await client(), r.data))
}

const holdingId = z.object({ holdingId: z.uuid() })

/** Permanent delete of a purchase, active or archived; its transfer goes too (14.8b). */
export async function deleteHoldingAction(input: unknown): Promise<WriteResult> {
  const r = holdingId.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that holding." }
  return refreshed(await deleteHolding(await client(), r.data))
}

const SALE_FIELDS = ["saleId", "instrumentId", "units", "price", "soldOn", "idempotencyKey", "entry", "amount", "accountId"] as const

/** Sell or edit a sale (14.8b). The units held are read on the server, never taken from the client. */
export async function saveSaleAction(input: unknown): Promise<WriteResult> {
  return refreshed(await saveSale(await client(), fields(input, SALE_FIELDS)))
}

const saleId = z.object({ saleId: z.uuid() })

export async function deleteSaleAction(input: unknown): Promise<WriteResult> {
  const r = saleId.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that sale." }
  return refreshed(await deleteSale(await client(), r.data))
}

const searchKind = z.enum(["share", "fund", "etf"]).optional()

/** Instrument search for the Add holding dialog (read-only; shared instruments), optionally one kind. */
export async function searchInstrumentsAction(query: unknown, kind?: unknown): Promise<InstrumentSearch> {
  const k = searchKind.safeParse(kind)
  return searchInstruments(await client(), typeof query === "string" ? query : "", k.success ? k.data : undefined)
}

const DEPOSIT_FIELDS = ["depositId", "bank", "label", "principal", "rate", "compounding", "startDate", "maturityDate", "idempotencyKey"] as const

export async function saveFixedDepositAction(input: unknown): Promise<WriteResult> {
  return refreshed(await saveFixedDeposit(await client(), fields(input, DEPOSIT_FIELDS)))
}

const depositRef = z.object({ depositId: z.uuid(), archived: z.boolean() })

export async function setFixedDepositArchivedAction(input: unknown): Promise<WriteResult> {
  const r = depositRef.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that fixed deposit." }
  return refreshed(await setFixedDepositArchived(await client(), r.data))
}

const depositId = z.object({ depositId: z.uuid() })

/** Permanent delete of an archived deposit (the database refuses any other). */
export async function deleteFixedDepositAction(input: unknown): Promise<WriteResult> {
  const r = depositId.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that fixed deposit." }
  return refreshed(await deleteFixedDeposit(await client(), r.data))
}

// ---- SIPs (14.8c) ------------------------------------------------------------------------

const SIP_FIELDS = ["sipId", "instrumentId", "amount", "dayOfMonth", "startDate", "endDate", "accountId", "idempotencyKey"] as const

/** Set up or edit an SIP. Recording an instalment is saveHoldingAction with sipId and sipDate. */
export async function saveSipAction(input: unknown): Promise<WriteResult> {
  return refreshed(await saveSip(await client(), fields(input, SIP_FIELDS)))
}

const SIP_GONE = "We couldn't find that SIP."
const sipPause = z.object({ sipId: z.uuid(), paused: z.boolean() })

export async function setSipPausedAction(input: unknown): Promise<WriteResult> {
  const r = sipPause.safeParse(input)
  if (!r.success) return { status: "error", message: SIP_GONE }
  return refreshed(await setSipPaused(await client(), r.data))
}

const sipRef = z.object({ sipId: z.uuid() })

export async function stopSipAction(input: unknown): Promise<WriteResult> {
  const r = sipRef.safeParse(input)
  if (!r.success) return { status: "error", message: SIP_GONE }
  return refreshed(await stopSip(await client(), r.data))
}

const sipSkip = z.object({ sipId: z.uuid(), date: z.iso.date(), idempotencyKey: z.uuid() })

export async function skipSipAction(input: unknown): Promise<WriteResult> {
  const r = sipSkip.safeParse(input)
  if (!r.success) return { status: "error", message: SIP_GONE }
  return refreshed(await skipSipInstalment(await client(), r.data))
}

const skipRef = z.object({ skipId: z.uuid() })

export async function undoSipSkipAction(input: unknown): Promise<WriteResult> {
  const r = skipRef.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that skip." }
  return refreshed(await undoSipSkip(await client(), r.data))
}

/** The SIP fund search (14.8c): open-ended schemes that take SIPs (read-only; shared instruments). */
export async function searchSipFundsAction(query: unknown): Promise<InstrumentSearch> {
  return searchSipFunds(await client(), typeof query === "string" ? query : "")
}
