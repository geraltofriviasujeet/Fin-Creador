import { type AppPlatform, type RomaRating, type RomaRatingInput, appVersionSchema, feedbackFormSchema, firstFieldErrors, romaRatingSchema } from "@fin-creador/schemas"
import type { UserClient } from "../income/client"
import type { WriteResult } from "../income/types"
import type { FormInput } from "../income/writers"

// In-app feedback and Roma answer ratings (14.0d, migration 20261204120000_feedback.sql), shared
// by web and mobile. Writes run as the signed-in user: RLS, the column grants and the triggers
// apply. The database copies a shared Roma answer itself; the client never sends its text.

export const FEEDBACK_THANKS = "Thanks! Your feedback reached the builder."
const FIX_FIELDS = "Please fix the highlighted fields."
const SIGNED_OUT = "Your session has ended. Please sign in again."
const GENERIC = "We couldn't send that. Please try again."

/** Database refusals (FC075–FC078) as messages for web and mobile; raw messages are never shown. */
export function feedbackErrorMessage(error: { code?: string } | null | undefined): { message: string; field?: string } {
  switch (error?.code) {
    case "FC075":
      return { message: "You've sent 10 messages today, the most for one day. Please try again tomorrow." }
    case "FC076":
      return { message: "Write 1 to 1,000 characters.", field: "message" }
    case "FC077":
      return { message: "That answer is no longer in your conversations." }
    case "FC078":
      return { message: "Keep it under 300 characters.", field: "comment" }
    default:
      return { message: GENERIC }
  }
}

export type FeedbackContext = { platform: AppPlatform; appVersion: string }

/** Sends one feedback message (form fields: kind, rating "" or 1–5, message). */
export async function sendFeedback(supabase: UserClient, input: FormInput, ctx: FeedbackContext): Promise<WriteResult> {
  const parsed = feedbackFormSchema.safeParse(input)
  if (!parsed.success) return { status: "error", message: FIX_FIELDS, fieldErrors: firstFieldErrors(parsed.error) }
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { status: "error", message: SIGNED_OUT }
  const v = parsed.data
  const { error } = await supabase.from("feedback").insert({
    platform: ctx.platform,
    // A version the database would refuse is sent as "unknown" rather than losing the message.
    app_version: appVersionSchema.safeParse(ctx.appVersion).success ? ctx.appVersion : "unknown",
    kind: v.kind,
    rating: v.rating,
    message: v.message,
  })
  if (error) {
    const m = feedbackErrorMessage(error)
    return m.field ? { status: "error", message: FIX_FIELDS, fieldErrors: { [m.field]: m.message } } : { status: "error", message: m.message }
  }
  return { status: "success", message: FEEDBACK_THANKS }
}

export type RateResult = { ok: true } | { ok: false; message: string; field?: string }

/** Rates one of the caller's Roma answers, or changes the rating. Repeat-safe. */
export async function rateRomaAnswer(supabase: UserClient, input: RomaRatingInput): Promise<RateResult> {
  const parsed = romaRatingSchema.safeParse(input)
  if (!parsed.success) {
    const fields = firstFieldErrors(parsed.error)
    return fields.comment ? { ok: false, message: fields.comment, field: "comment" } : { ok: false, message: GENERIC }
  }
  const v = parsed.data
  const { error } = await supabase.rpc("rate_roma_answer", {
    p_message_id: v.messageId,
    p_rating: v.rating,
    ...(v.reason ? { p_reason: v.reason } : {}),
    ...(v.comment ? { p_comment: v.comment } : {}),
    p_share: v.share,
  })
  if (error) return { ok: false, ...feedbackErrorMessage(error) }
  return { ok: true }
}

/** The caller's ratings of these answers (RLS: own rows only). Empty when they can't be read. */
export async function loadRomaRatings(supabase: UserClient, messageIds: readonly string[]): Promise<Record<string, RomaRating>> {
  if (messageIds.length === 0) return {}
  const { data, error } = await supabase.from("roma_feedback").select("message_id, rating").in("message_id", [...messageIds])
  if (error || !data) return {}
  const out: Record<string, RomaRating> = {}
  for (const row of data) if (row.message_id && (row.rating === "up" || row.rating === "down")) out[row.message_id] = row.rating
  return out
}

export * from "./ui"
