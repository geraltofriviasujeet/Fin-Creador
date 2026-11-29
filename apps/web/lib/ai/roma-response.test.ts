import { describe, expect, it } from "vitest"
import { ROMA_CHAT_ERROR_CODES, type RomaChatErrorCode, type RomaChatResponse, romaChatResponseSchema } from "@fin-creador/schemas"
import { CHAT_MESSAGES, type ChatErrorCode, type ChatResponseBody } from "./handle"

// The shared response schema (13d) against the route's own type: every body the route can send
// is a RomaChatResponse (checked by typecheck), and the error codes are the same both ways.

type Assignable<T extends U, U> = T
type _BodyFitsSchema = Assignable<ChatResponseBody, RomaChatResponse>
type _SameCodes = [Assignable<ChatErrorCode, RomaChatErrorCode>, Assignable<RomaChatErrorCode, ChatErrorCode>]

describe("romaChatResponseSchema", () => {
  it("knows every error code the route sends, and parses each error body", () => {
    expect([...ROMA_CHAT_ERROR_CODES].sort()).toEqual(Object.keys(CHAT_MESSAGES).sort())
    for (const code of ROMA_CHAT_ERROR_CODES) {
      expect(romaChatResponseSchema.parse({ status: "error", code, message: CHAT_MESSAGES[code] })).toEqual({ status: "error", code, message: CHAT_MESSAGES[code] })
    }
  })

  it("parses an answer and drops keys it doesn't know", () => {
    const body: ChatResponseBody = {
      status: "answer",
      answer: "You spent ₹12,400 on food in October.",
      figures: [{ label: "Food, October", value: "₹12,400" }],
      periods: [{ from: "2026-10-01", to: "2026-10-31" }],
      basis: { records: true, knowledge: false, calculated: false },
      checks: [{ kind: "what_if", goal: "Car", verdict: "On track", assumptions: [], comparison: { before: "Dec 2028", after: "Jun 2028", rows: [{ label: "Done by", before: "Dec 2028", after: "Jun 2028" }] } }],
      conversationId: "33333333-3333-4333-8333-333333333333",
      saved: true,
    }
    expect(romaChatResponseSchema.parse({ ...body, later: "field" })).toEqual(body)
  })

  it("refuses a body that isn't one the route sends", () => {
    expect(romaChatResponseSchema.safeParse({ status: "answer", answer: "Hi" }).success).toBe(false)
    expect(romaChatResponseSchema.safeParse({ status: "error", code: "forbidden", message: "Not allowed." }).success).toBe(false)
    expect(romaChatResponseSchema.safeParse(null).success).toBe(false)
  })
})
