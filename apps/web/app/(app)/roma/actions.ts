"use server"

import { type RateResult, deleteAllRomaConversations, deleteRomaConversation, loadRomaLookupsLeft, logClientError, rateRomaAnswer, romaFailureToLog } from "@fin-creador/api"
import type { RomaRatingInput } from "@fin-creador/schemas"
import { readSearchConfig } from "@/lib/ai/config"
import type { LookupsLeft } from "@/lib/ai/plan/intake"
import { WEB_APP, createClient } from "@/lib/supabase/server"

// Agreeing, in Roma, to transaction descriptions being sent (Sprint 10.2). The database sets
// roma_descriptions_ok_at to its own now() whatever is sent (profiles_roma_consent), and
// refuses it while Roma is off. RLS limits the row to the caller.
export async function allowRomaDescriptionsAction(): Promise<{ ok: boolean }> {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { ok: false }
  const { data, error } = await supabase
    .from("profiles")
    .update({ roma_descriptions_ok_at: new Date().toISOString() })
    .eq("id", auth.user.id)
    .select("id")
    .maybeSingle()
  return { ok: !error && Boolean(data) }
}

// Deleting conversations (Sprint 10.3): one, or all of the caller's (shared with the phone in
// packages/api). RLS limits the delete to their own rows; the turns go with each conversation.
export async function deleteRomaConversationAction(conversationId: string): Promise<{ ok: boolean }> {
  return deleteRomaConversation(await createClient(), conversationId)
}

export async function deleteAllRomaConversationsAction(): Promise<{ ok: boolean }> {
  return deleteAllRomaConversations(await createClient())
}

// Web lookups left for the caller (10.9 follow-up), for the plan intake to say before the form
// is filled in. Advice only: roma_search_begin decides when a lookup is sent. Null when it
// can't be read (the intake then goes on as before; the plan still says what happened).
export async function romaLookupsLeftAction(): Promise<LookupsLeft | null> {
  return loadRomaLookupsLeft(await createClient(), readSearchConfig(process.env).status !== "off")
}

// 👍 / 👎 on one of the caller's Roma answers (14.0d), shared with the phone in packages/api.
// RLS and the trigger limit it to their own turns; the database copies a shared answer itself.
export async function rateRomaAnswerAction(input: RomaRatingInput): Promise<RateResult> {
  return rateRomaAnswer(await createClient(), input)
}

// A Roma request that gave no answer (14.0e): its error code only, never the question.
export async function logRomaFailureAction(code: string): Promise<void> {
  if (!romaFailureToLog("error", code)) return
  await logClientError(await createClient(), WEB_APP, "roma", code)
}
