import { type DateRange, type IsoDate, addDays } from "@fin-creador/domain"
import { type RomaChatAnswer, type RomaConversationKind, type RomaLookupsLeft, romaLookupsLeftSchema } from "@fin-creador/schemas"
import { z } from "zod"
import { readableAnswer } from "./readable"
import type { UserClient } from "../income/client"
import { loadRomaRatings } from "../feedback"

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

/** Tools that read neither the person's records nor the knowledge base (tax_estimate works on the figures the person typed). */
const NEITHER_TOOLS = new Set(["web_price_lookup", "web_price_figures", "tax_estimate"])

/** What an answer was built from, by the tools that actually ran: the chip above it. */
export type AnswerBasis = { records: boolean; knowledge: boolean; calculated: boolean }

export function answerBasis(tools: readonly string[]): AnswerBasis {
  return {
    records: tools.some((t) => t !== "knowledge_search" && !NEITHER_TOOLS.has(t)),
    knowledge: tools.includes("knowledge_search"),
    // A tax estimate worked out in code from the tax rules (10.6d).
    calculated: tools.includes("tax_estimate"),
  }
}

/** A stored daterange ("[2026-10-01,2026-11-01)") as an inclusive period; null if it isn't one. */
export function fromDateRangeLiteral(literal: string): DateRange | null {
  const match = /^([[(])(\d{4}-\d{2}-\d{2}),(\d{4}-\d{2}-\d{2})([\])])$/.exec(literal)
  if (!match) return null
  const [, open, from, to, close] = match as unknown as [string, string, IsoDate, IsoDate, string]
  const start = open === "[" ? from : addDays(from, 1)
  const end = close === "]" ? to : addDays(to, -1)
  return start <= end ? { start, end } : null
}

/** One stored turn of an opened conversation, as an answer a client shows. */
export type RomaStoredTurn = { id: string; question: string; answer: RomaChatAnswer }

/**
 * A conversation's turns, oldest first, for the phone (13d PR 4): the question, the answer's
 * text, its periods and what it was built from. Cards, plans and sources kept with a turn are
 * the web's to show (it reads them in its own page); the phone shows the text. Null when the
 * conversation isn't the caller's (RLS) or is gone; "error" when it can't be read.
 */
export async function loadRomaConversationTurns(supabase: UserClient, conversationId: string): Promise<RomaStoredTurn[] | null | "error"> {
  const id = conversationIdSchema.safeParse(conversationId)
  if (!id.success) return null
  const [conversation, messages] = await Promise.all([
    supabase.from("ai_conversations").select("id").eq("id", id.data).maybeSingle(),
    supabase.from("ai_messages").select("id, question, answer, periods, tools").eq("conversation_id", id.data).order("seq", { ascending: true }),
  ])
  if (conversation.error || messages.error) return "error"
  if (!conversation.data) return null
  // The person's 👍 / 👎 on these turns (14.0d); a failed read only leaves them unmarked.
  const ratings = await loadRomaRatings(supabase, messages.data.map((m) => m.id))
  return messages.data.map((m) => ({
    id: m.id,
    question: m.question,
    answer: {
      status: "answer",
      answer: readableAnswer(m.answer),
      figures: [],
      periods: (m.periods as string[]).flatMap((p) => {
        const range = fromDateRangeLiteral(p)
        return range ? [{ from: range.start, to: range.end }] : []
      }),
      basis: answerBasis(m.tools),
      messageId: m.id,
      ...(ratings[m.id] ? { rating: ratings[m.id] } : {}),
      conversationId: id.data,
      saved: true,
    },
  }))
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
