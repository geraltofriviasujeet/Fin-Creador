import { formatUnits, scaledToInputString } from "@fin-creador/domain"
import { UNITS_OR_NAV, firstFieldErrors, holdingFormSchema, saleFormSchema, sellTooMany } from "@fin-creador/schemas"
import { TODAY_UNAVAILABLE, type UserClient, userToday } from "../income/client"
import type { WriteResult } from "../income/types"
import type { FormInput } from "../income/writers"
import { ledgerErrorMessage } from "../ledger-errors"
import { sipDbError } from "./sips"

// Writes for purchases and sales, shared by web and mobile. They run as the signed-in user (RLS,
// column grants and the triggers of migrations 20261027120000 and 20261208120000 apply). Since
// 14.8b a purchase may name the account it was paid from and a sale the account it went into:
// the database posts, changes and removes the matching transfer in the same statement.

const FIX_FIELDS = "Please fix the highlighted fields."
const SIGNED_OUT = "Your session has ended. Please sign in again."
const NOT_FOUND = "We couldn't find that holding. Reload and try again."

export type HoldingWriteResult = (WriteResult & { status: "error" }) | { status: "success"; message: string; holdingId: string }

// 14.8b: account and sale errors, on the field they are about.
const INVESTMENT_ERRORS: Record<string, { message: string; field?: string }> = {
  FC001: { message: "This account is archived. Choose another account.", field: "accountId" },
  FC002: { message: "Investments are in INR. Choose an INR account.", field: "accountId" },
  FC010: { message: "We couldn't find that account. Choose another.", field: "accountId" },
  FC038: { message: "Choose a bank, cash or other account.", field: "accountId" },
  FC039: { message: "That date is before this account's opening balance. Choose another account or \"Already own this\".", field: "accountId" },
  FC082: { message: "This changes only from Investments." },
}

function dbError(error: { code?: string; message?: string; details?: string }, dateField = "buyDate"): WriteResult & { status: "error" } {
  if (error.code === "FC081") {
    const held = Number(error.details)
    const message = Number.isSafeInteger(held) && held >= 0 ? sellTooMany(formatUnits(held)) : "You can't sell more units than you hold on that date."
    return { status: "error", message: FIX_FIELDS, fieldErrors: { units: message } }
  }
  if (error.code === "FC085" || error.code === "FC086" || (error.code === "FC008" && (error.message ?? "").includes("SIP"))) return sipDbError(error)
  if (error.code === "FC003") return { status: "error", message: FIX_FIELDS, fieldErrors: { [dateField]: "The date can't be in the future." } }
  const own = error.code ? INVESTMENT_ERRORS[error.code] : undefined
  const m = own ?? ledgerErrorMessage(error)
  return m.field ? { status: "error", message: FIX_FIELDS, fieldErrors: { [m.field]: m.message } } : { status: "error", message: m.message }
}

const isDuplicateKey = (error: { code?: string; message?: string }) =>
  error.code === "23505" && (error.message ?? "").includes("investments_idempotency_unique")

/**
 * Adds a record (no `holdingId`; once per request key: a repeated submit returns the record
 * the first one created) or edits one in place (`holdingId`; the instrument never changes).
 */
export async function saveHolding(supabase: UserClient, input: FormInput): Promise<HoldingWriteResult> {
  const day = await userToday(supabase)
  if (!day.ok) return { status: "error", message: day.reason === "unauthenticated" ? SIGNED_OUT : TODAY_UNAVAILABLE }
  const filled = await withStoredNav(supabase, input)
  if (filled === "unknown") return { status: "error", message: FIX_FIELDS, fieldErrors: { units: `${UNITS_OR_NAV}. We only have the latest NAV.` } }
  const parsed = holdingFormSchema({ today: day.today }).safeParse(filled)
  if (!parsed.success) return { status: "error", message: FIX_FIELDS, fieldErrors: firstFieldErrors(parsed.error) }
  const h = parsed.data
  // An edit sent without the account field (a client from before 14.8b) keeps the account.
  const fields = { units_scaled: h.unitsScaled, buy_price_scaled: h.buyPriceScaled, buy_date: h.buyDate, ...(h.holdingId && input.accountId === undefined ? {} : { account_id: h.accountId }) }

  if (h.holdingId) {
    const { data, error } = await supabase.from("investments").update(fields).eq("id", h.holdingId).select("id")
    if (error) return dbError(error)
    if (!data?.length) return { status: "error", message: NOT_FOUND }
    return { status: "success", message: "Purchase saved.", holdingId: h.holdingId }
  }

  const { data, error } = await supabase
    .from("investments")
    // No isin_at_entry: the database copies it from the instrument.
    .insert({ ...fields, instrument_id: h.instrumentId!, idempotency_key: h.idempotencyKey!, ...(h.sipId ? { sip_id: h.sipId, sip_date: h.sipDate } : {}) })
    .select("id")
    .single()
  if (error && isDuplicateKey(error)) {
    // The first submit already added it: answer with that record instead of an error.
    const { data: first } = await supabase.from("investments").select("id").eq("idempotency_key", h.idempotencyKey!).maybeSingle()
    if (first) return { status: "success", message: h.sipId ? "SIP instalment recorded." : "Holding added.", holdingId: first.id }
  }
  if (error && h.sipId && error.code === "23505" && (error.message ?? "").includes("investments_sip_once")) return sipDbError({ code: "FC086" })
  if (error || !data) return dbError(error ?? {})
  return { status: "success", message: h.sipId ? "SIP instalment recorded." : "Holding added.", holdingId: data.id }
}

/**
 * A fund bought by amount with neither units nor NAV typed (14.8b): the NAV we hold is used when
 * it is the buy date's (the instruments table keeps only the latest NAV and its date). Otherwise
 * "unknown": the person is asked for the units or the NAV. Any other input is returned as it is.
 */
async function withStoredNav(supabase: UserClient, input: FormInput): Promise<FormInput | "unknown"> {
  const blank = (k: string) => (input[k] ?? "").trim() === ""
  if ((input.entry ?? "").trim() !== "amount" || !blank("units") || !blank("buyPrice") || blank("amount")) return input
  const holdingId = (input.holdingId ?? "").trim()
  const instrumentId = (input.instrumentId ?? "").trim()
  const { data } = holdingId
    ? await supabase.from("investments").select("instruments (last_price_scaled, price_date)").eq("id", holdingId).maybeSingle()
    : await supabase.from("instruments").select("last_price_scaled, price_date").eq("id", instrumentId).maybeSingle().then((r) => ({ data: r.data ? { instruments: r.data } : null }))
  const instrument = data?.instruments
  if (!instrument || instrument.price_date !== (input.buyDate ?? "").trim()) return "unknown"
  return { ...input, buyPrice: scaledToInputString(instrument.last_price_scaled) }
}

/** Archive (kept, out of the totals) or restore a record. The database stamps the time. */
export async function setHoldingArchived(supabase: UserClient, input: { holdingId: string; archived: boolean }): Promise<HoldingWriteResult> {
  const { data, error } = await supabase
    .from("investments")
    .update({ archived_at: input.archived ? new Date().toISOString() : null })
    .eq("id", input.holdingId)
    .select("id")
  if (error) return dbError(error)
  if (!data?.length) return { status: "error", message: NOT_FOUND }
  return { status: "success", message: input.archived ? "Holding archived." : "Holding restored.", holdingId: input.holdingId }
}

/**
 * Deletes a purchase permanently, active or archived (14.8b; it can't be undone). The database
 * removes its transfer too (the account gets the money back) and refuses when its units were sold.
 */
export async function deleteHolding(supabase: UserClient, input: { holdingId: string }): Promise<WriteResult> {
  const { error } = await supabase.rpc("delete_investment_purchase", { p_id: input.holdingId })
  if (error?.code === "FC008") return { status: "error", message: NOT_FOUND }
  if (error?.code === "FC081") return { status: "error", message: "Some of these units were sold. Delete those sales first." }
  if (error) return dbError(error)
  return { status: "success", message: "Purchase deleted." }
}

export type SaleWriteResult = (WriteResult & { status: "error" }) | { status: "success"; message: string; saleId: string }

const SALE_NOT_FOUND = "We couldn't find that sale. Reload and try again."

/**
 * Units that can be sold: the instrument's active purchases less its sales, leaving out the
 * sale being edited. Null when it can't be read.
 */
async function sellableUnits(supabase: UserClient, input: FormInput): Promise<number | null> {
  const saleId = (input.saleId ?? "").trim()
  let instrumentId = (input.instrumentId ?? "").trim()
  if (saleId) {
    const { data } = await supabase.from("investment_sales").select("instrument_id").eq("id", saleId).maybeSingle()
    if (!data) return null
    instrumentId = data.instrument_id
  }
  if (!instrumentId) return 0
  const [buys, sales] = await Promise.all([
    supabase.from("investments").select("units_scaled").eq("instrument_id", instrumentId).is("archived_at", null),
    supabase.from("investment_sales").select("id, units_scaled").eq("instrument_id", instrumentId),
  ])
  if (buys.error || sales.error) return null
  const bought = buys.data.reduce((sum, b) => sum + b.units_scaled, 0)
  return bought - sales.data.filter((x) => x.id !== saleId).reduce((sum, x) => sum + x.units_scaled, 0)
}

/**
 * Sells (no `saleId`; once per request key) or edits a sale (`saleId`). Units may not be more
 * than are held (sellableUnits); the database checks it again, date by date (FC081). With an
 * account the money comes back as a transfer, not income.
 */
export async function saveSale(supabase: UserClient, input: FormInput): Promise<SaleWriteResult> {
  const day = await userToday(supabase)
  if (!day.ok) return { status: "error", message: day.reason === "unauthenticated" ? SIGNED_OUT : TODAY_UNAVAILABLE }
  const held = await sellableUnits(supabase, input)
  if (held === null) return { status: "error", message: SALE_NOT_FOUND }
  const parsed = saleFormSchema({ today: day.today, heldUnitsScaled: held }).safeParse(input)
  if (!parsed.success) return { status: "error", message: FIX_FIELDS, fieldErrors: firstFieldErrors(parsed.error) }
  const v = parsed.data
  const fields = { units_scaled: v.unitsScaled, price_scaled: v.priceScaled, sold_on: v.soldOn, account_id: v.accountId }

  if (v.saleId) {
    const { data, error } = await supabase.from("investment_sales").update(fields).eq("id", v.saleId).select("id")
    if (error) return dbError(error, "soldOn")
    if (!data?.length) return { status: "error", message: SALE_NOT_FOUND }
    return { status: "success", message: "Sale saved.", saleId: v.saleId }
  }
  const { data, error } = await supabase
    .from("investment_sales")
    .insert({ ...fields, instrument_id: v.instrumentId!, idempotency_key: v.idempotencyKey! })
    .select("id")
    .single()
  if (error?.code === "23505" && (error.message ?? "").includes("investment_sales_idempotency_unique")) {
    const { data: first } = await supabase.from("investment_sales").select("id").eq("idempotency_key", v.idempotencyKey!).maybeSingle()
    if (first) return { status: "success", message: "Sale saved.", saleId: first.id }
  }
  if (error || !data) return dbError(error ?? {}, "soldOn")
  return { status: "success", message: "Sale saved.", saleId: data.id }
}

/** Deletes a sale; the database removes its transfer too. */
export async function deleteSale(supabase: UserClient, input: { saleId: string }): Promise<WriteResult> {
  const { error } = await supabase.rpc("delete_investment_sale", { p_id: input.saleId })
  if (error?.code === "FC008") return { status: "error", message: SALE_NOT_FOUND }
  if (error) return dbError(error, "soldOn")
  return { status: "success", message: "Sale deleted." }
}
