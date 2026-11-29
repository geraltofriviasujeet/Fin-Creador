import { type RomaConversationKind, type RomaLookupsLeft, romaLookupsLeftSchema } from "@fin-creador/schemas"
import { z } from "zod"
import type { UserClient } from "../income/client"

// Roma's history, deleting and web lookups left (Sprint 10.3 and 10.9, shared in 13d), for the
// web and the phone. Everything runs as the signed-in user: RLS limits every read and delete
// to their own conversations, and a conversation's turns go with it (on delete cascade).

/** How many conversations History lists, newest first. */
export const LISTED_ROMA_CONVERSATIONS = 50

const conversationIdSchema = z.uuid()

export type RomaConversationSummary = { id: string; title: string; lastMessageAt: string; kind: RomaConversationKind }

/**
 * The caller's conversations, newest first, each with its type marker. Only a plan's kind is
 * read, never the plan; a failed kind read only shows them as questions. Null when the list
 * can't be read.
 */
export async function loadRomaConversations(supabase: UserClient, limit = LISTED_ROMA_CONVERSATIONS): Promise<RomaConversationSummary[] | null> {
  const list = await supabase.from("ai_conversations").select("id, title, last_message_at").order("last_message_at", { ascending: false }).limit(limit)
  if (list.error) return null
  const ids = list.data.map((c) => c.id)
  const plans = ids.length > 0 ? await supabase.from("ai_messages").select("conversation_id, kind:plan->>kind").not("plan", "is", null).in("conversation_id", ids) : null
  const kindOf = (id: string): RomaConversationKind => {
    const kind = plans?.data?.find((m) => m.conversation_id === id)?.kind
    return kind === "trip" || kind === "purchase" ? kind : "question"
  }
  return list.data.map((c) => ({ id: c.id, title: c.title, lastMessageAt: c.last_message_at, kind: kindOf(c.id) }))
}

/** Deletes one of the caller's conversations (RLS); an id that isn't a uuid is refused unsent. */
export async function deleteRomaConversation(supabase: UserClient, conversationId: string): Promise<{ ok: boolean }> {
  const id = conversationIdSchema.safeParse(conversationId)
  if (!id.success) return { ok: false }
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { ok: false }
  const { error } = await supabase.from("ai_conversations").delete().eq("id", id.data)
  return { ok: !error }
}

/** Deletes all of the caller's conversations. */
export async function deleteAllRomaConversations(supabase: UserClient): Promise<{ ok: boolean }> {
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { ok: false }
  const { error } = await supabase.from("ai_conversations").delete().eq("user_id", auth.user.id)
  return { ok: !error }
}

/**
 * Web lookups left for the caller (roma_search_remaining): advice for the plan intake;
 * roma_search_begin decides when a lookup is sent. `searchOn` is the server's web-lookup
 * setting (a client without it passes true and the database answers). Null when it can't be read.
 */
export async function loadRomaLookupsLeft(supabase: UserClient, searchOn = true): Promise<RomaLookupsLeft | null> {
  if (!searchOn) return { outcome: "disabled", credits: 0, limitedBy: null }
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return null
  const { data, error } = await supabase.rpc("roma_search_remaining")
  const row = data?.[0]
  if (error || !row) return null
  const parsed = romaLookupsLeftSchema.safeParse({ outcome: row.outcome, credits: row.credits, limitedBy: row.limited_by })
  return parsed.success ? parsed.data : null
}
