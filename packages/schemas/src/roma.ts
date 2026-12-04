import { z } from "zod"
import type { PlanRequest } from "./roma-plan"

// Roma's wire shapes (Sprint 13d), shared by the web and the phone. The answer body is built in
// code by the web's POST /api/ai/chat (apps/web/lib/ai/handle.ts, ChatResponseBody); a client
// parses it with romaChatResponseSchema before showing anything, so a body that isn't what the
// route sends is treated as an error, never rendered. Unknown keys are dropped, so the route can
// add a field without breaking an older phone build. A compile-time check in the web
// (lib/ai/roma-response.test.ts) proves every body the route can send matches this schema.

export const ROMA_CHAT_ERROR_CODES = [
  "signed_out",
  "invalid",
  "conversation_missing",
  "off",
  "not_enabled",
  "global_budget",
  "user_budget",
  "daily_limit",
  "unverified",
  "tone",
  "timeout",
  "refusal",
  "unavailable",
] as const
export type RomaChatErrorCode = (typeof ROMA_CHAT_ERROR_CODES)[number]

/** The longest question Roma takes, on the web and the phone (the route refuses longer ones). */
export const MAX_QUESTION_CHARS = 500

const text = z.string()
const period = z.object({ from: text, to: text })

const whatIfComparison = z.object({
  before: text,
  after: text,
  rows: z.array(z.object({ label: text, before: text, after: text })),
})

const romaCheck = z.object({
  kind: z.enum(["trip", "what_if"]).optional(),
  goal: text,
  verdict: text,
  caveat: text.optional(),
  assumptions: z.array(text),
  web: z.object({ verdict: text, summary: text, webOnly: z.literal(true).optional() }).optional(),
  comparison: whatIfComparison.optional(),
  lines: z.array(text).optional(),
})

const webBlock = z.object({
  figures: z.array(
    z.object({
      id: text,
      label: text,
      amount: text,
      scale: text,
      value: text,
      currency: text,
      per: text,
      site: text,
      url: text,
      bound: z.enum(["from", "up_to"]).optional(),
    }),
  ),
  totals: z.array(
    z.object({
      currency: text,
      lines: z.number(),
      costLines: z.array(text),
      low: text,
      high: text,
      bound: z.enum(["at_least", "at_most", "mixed"]).optional(),
    }),
  ),
  trip: z.object({ nights: z.number(), travellers: z.number() }).optional(),
})

const citation = z.object({
  n: z.number(),
  title: text,
  source: text,
  url: text.optional(),
  linkPending: z.literal(true).optional(),
  financialYear: text.optional(),
  outOfDate: z.literal(true).optional(),
  passages: z.array(text),
})

const taxBlock = z.object({
  taxYear: text,
  outOfDate: z.literal(true).optional(),
  regimes: z.array(z.object({ title: text, rows: z.array(z.object({ label: text, value: text, total: z.literal(true).optional() })) })),
  comparison: text,
  assumptions: z.array(text),
  sources: z.array(text),
})

export const romaChatAnswerSchema = z.object({
  status: z.literal("answer"),
  answer: text,
  figures: z.array(z.object({ label: text, value: text })),
  periods: z.array(period),
  basis: z.object({ records: z.boolean(), knowledge: z.boolean(), calculated: z.boolean() }),
  descriptionsNotice: z.literal(true).optional(),
  checks: z.array(romaCheck).optional(),
  web: webBlock.optional(),
  webNotices: z.array(text).optional(),
  citations: z.array(citation).optional(),
  tax: taxBlock.optional(),
  // A detailed plan (10.9). Its full shape (checkedPlanSchema) is checked where it is shown, so
  // an older client still reads the rest of the answer.
  plan: z.unknown().optional(),
  planLink: z.object({ messageId: text, goal: z.object({ id: text, name: text }).nullable() }).optional(),
  // The stored turn and the person's rating of it (14.0d): 👍 / 👎 show only with an id.
  messageId: text.optional(),
  rating: z.enum(["up", "down"]).optional(),
  conversationId: text.nullable(),
  saved: z.boolean(),
})

export const romaChatErrorSchema = z.object({
  status: z.literal("error"),
  code: z.enum(ROMA_CHAT_ERROR_CODES),
  message: text,
})

export const romaChatResponseSchema = z.discriminatedUnion("status", [romaChatAnswerSchema, romaChatErrorSchema])
export type RomaChatResponse = z.infer<typeof romaChatResponseSchema>
export type RomaChatAnswer = z.infer<typeof romaChatAnswerSchema>

/** What a client sends: the question, and the conversation it continues (absent or null starts a new one). The route validates it. */
export type RomaChatRequest = { question: string; conversationId?: string | null; /** A plan from the intake (10.9; the phone from 13d PR 6): answered by the plan run. */ plan?: PlanRequest }

/** Web lookups left for the caller (10.9 follow-up): advice before a plan intake; the database decides. */
export const romaLookupsLeftSchema = z.object({
  outcome: z.enum(["ok", "disabled", "monthly_cap", "daily_limit"]),
  credits: z.number().int().min(0),
  limitedBy: z.enum(["day", "month"]).nullable(),
})
export type RomaLookupsLeft = z.infer<typeof romaLookupsLeftSchema>

/** A listed conversation's type marker: a trip or purchase plan, or questions. */
export type RomaConversationKind = "question" | "trip" | "purchase"

/**
 * GET /api/ai/status (13d PR 3): whether Roma can answer this caller, read before the phone
 * shows the chat. `enabled` is the person's own opt-in (profiles.roma_enabled); `available`
 * the server's switch (LLM_ENABLED and a working provider). `lookups` is null when the count
 * can't be read; its outcome is "disabled" when the server has web lookups off.
 */
export const romaStatusSchema = z.object({
  status: z.literal("ok"),
  enabled: z.boolean(),
  available: z.boolean(),
  lookups: romaLookupsLeftSchema.nullable(),
})
export type RomaStatus = z.infer<typeof romaStatusSchema>
