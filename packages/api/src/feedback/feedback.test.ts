import { describe, expect, it } from "vitest"
import type { UserClient } from "../income/client"
import { FEEDBACK_THANKS, loadRomaRatings, rateRomaAnswer, sendFeedback } from "./index"

type DbError = { code: string; message: string } | null

/** Stand-in for the signed-in user's client: records inserts and rpc calls. */
function fakeClient({ error = null as DbError, signedIn = true, rows = [] as unknown[] } = {}) {
  const inserts: { table: string; row: unknown }[] = []
  const rpcs: { fn: string; args: Record<string, unknown> }[] = []
  const client = {
    auth: { getUser: async () => ({ data: { user: signedIn ? { id: "user-1" } : null } }) },
    from: (table: string) => ({
      insert: async (row: unknown) => (inserts.push({ table, row }), { error }),
      select: () => ({ in: async () => ({ data: rows, error }) }),
    }),
    rpc: async (fn: string, args: Record<string, unknown>) => (rpcs.push({ fn, args }), { data: null, error }),
  }
  return { client: client as unknown as UserClient, inserts, rpcs }
}

const MESSAGE_ID = "bbbbbbbb-0000-4000-8000-000000000001"
const web = { platform: "web" as const, appVersion: "0.1.0" }

describe("sendFeedback", () => {
  it("sends the kind, optional stars, trimmed text, platform and version", async () => {
    const { client, inserts } = fakeClient()
    expect(await sendFeedback(client, { kind: "idea", rating: "4", message: "  Dark mode  " }, web)).toEqual({ status: "success", message: FEEDBACK_THANKS })
    expect(inserts).toEqual([{ table: "feedback", row: { platform: "web", app_version: "0.1.0", kind: "idea", rating: 4, message: "Dark mode" } }])
  })

  it("sends no rating when no stars are chosen", async () => {
    const { client, inserts } = fakeClient()
    await sendFeedback(client, { kind: "bug", rating: "", message: "Chart cut off" }, { platform: "android", appVersion: "1.0.0" })
    expect(inserts[0]?.row).toMatchObject({ rating: null, platform: "android" })
  })

  it("never sends free text as the version", async () => {
    const { client, inserts } = fakeClient()
    await sendFeedback(client, { kind: "bug", message: "x" }, { platform: "ios", appVersion: "1.0 (my phone)" })
    expect(inserts[0]?.row).toMatchObject({ app_version: "unknown" })
  })

  it("checks the form before sending anything", async () => {
    const { client, inserts } = fakeClient()
    expect(await sendFeedback(client, { kind: "", rating: "7", message: " " }, web)).toEqual({
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: { kind: "Choose what this is about", rating: "Choose 1 to 5 stars", message: "Write a few words" },
    })
    expect(await sendFeedback(client, { kind: "bug", message: "a".repeat(1001) }, web)).toMatchObject({ fieldErrors: { message: "Keep it under 1,000 characters" } })
    expect(inserts).toEqual([])
  })

  it("says the daily limit plainly (FC075)", async () => {
    const { client } = fakeClient({ error: { code: "FC075", message: "raw" } })
    expect(await sendFeedback(client, { kind: "bug", message: "x" }, web)).toEqual({
      status: "error",
      message: "You've sent 10 messages today, the most for one day. Please try again tomorrow.",
    })
  })

  it("sends nothing when signed out", async () => {
    const { client, inserts } = fakeClient({ signedIn: false })
    expect((await sendFeedback(client, { kind: "bug", message: "x" }, web)).status).toBe("error")
    expect(inserts).toEqual([])
  })
})

describe("rateRomaAnswer", () => {
  it("sends a 👍 without reason, comment or sharing", async () => {
    const { client, rpcs } = fakeClient()
    expect(await rateRomaAnswer(client, { messageId: MESSAGE_ID, rating: "up", reason: "too_long", comment: "x", share: true })).toEqual({ ok: true })
    expect(rpcs).toEqual([{ fn: "rate_roma_answer", args: { p_message_id: MESSAGE_ID, p_rating: "up", p_share: false } }])
  })

  it("sends a 👎 with its reason, trimmed comment and the share choice", async () => {
    const { client, rpcs } = fakeClient()
    await rateRomaAnswer(client, { messageId: MESSAGE_ID, rating: "down", reason: "wrong_numbers", comment: "  Off by a lot ", share: true })
    expect(rpcs[0]?.args).toEqual({ p_message_id: MESSAGE_ID, p_rating: "down", p_reason: "wrong_numbers", p_comment: "Off by a lot", p_share: true })
  })

  it("shares nothing unless asked", async () => {
    const { client, rpcs } = fakeClient()
    await rateRomaAnswer(client, { messageId: MESSAGE_ID, rating: "down" })
    expect(rpcs[0]?.args).toEqual({ p_message_id: MESSAGE_ID, p_rating: "down", p_share: false })
  })

  it("refuses a long comment or a bad id without calling the database", async () => {
    const { client, rpcs } = fakeClient()
    expect(await rateRomaAnswer(client, { messageId: MESSAGE_ID, rating: "down", comment: "a".repeat(301) })).toEqual({
      ok: false,
      message: "Keep it under 300 characters",
      field: "comment",
    })
    expect((await rateRomaAnswer(client, { messageId: "not-an-id", rating: "up" })).ok).toBe(false)
    expect(rpcs).toEqual([])
  })

  it("says when the answer is gone (FC077)", async () => {
    const { client } = fakeClient({ error: { code: "FC077", message: "raw" } })
    expect(await rateRomaAnswer(client, { messageId: MESSAGE_ID, rating: "up" })).toEqual({ ok: false, message: "That answer is no longer in your conversations." })
  })
})

describe("loadRomaRatings", () => {
  it("maps answers to their rating and skips cleared ones", async () => {
    const { client } = fakeClient({ rows: [{ message_id: "m1", rating: "up" }, { message_id: null, rating: "down" }, { message_id: "m2", rating: "down" }] })
    expect(await loadRomaRatings(client, ["m1", "m2"])).toEqual({ m1: "up", m2: "down" })
  })

  it("is empty for no answers or a failed read", async () => {
    expect(await loadRomaRatings(fakeClient().client, [])).toEqual({})
    expect(await loadRomaRatings(fakeClient({ error: { code: "500", message: "x" } }).client, ["m1"])).toEqual({})
  })
})
