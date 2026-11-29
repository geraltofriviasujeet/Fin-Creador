import { describe, expect, it } from "vitest"
import type { UserClient } from "../income/client"
import { deleteAllRomaConversations, deleteRomaConversation, loadRomaConversationTurns, loadRomaConversations, loadRomaLookupsLeft } from "./history"

const USER = "11111111-1111-4111-8111-111111111111"
const C1 = "c1000000-0000-4000-8000-000000000001"
const C2 = "c2000000-0000-4000-8000-000000000002"
const C3 = "c3000000-0000-4000-8000-000000000003"

type Call = { table: string; op: string; filters: [string, unknown][] }
type Answer = { data: unknown; error: { code: string; message: string } | null }

/** Stand-in for the signed-in user's client: records each table call; `answer` decides what it returns. */
function fakeClient(o: { signedIn?: boolean; answer?: (call: Call) => Answer; rpc?: Answer } = {}) {
  const calls: Call[] = []
  const rpcs: string[] = []
  const from = (table: string) => {
    const call: Call = { table, op: "select", filters: [] }
    const builder = {
      select: () => builder,
      delete: () => ((call.op = "delete"), builder),
      order: () => builder,
      maybeSingle: () => builder,
      limit: (n: number) => (call.filters.push(["limit", n]), builder),
      not: (column: string) => (call.filters.push([`not ${column}`, null]), builder),
      in: (column: string, values: unknown) => (call.filters.push([`in ${column}`, values]), builder),
      eq: (column: string, value: unknown) => (call.filters.push([column, value]), builder),
      then: (resolve: (a: Answer) => unknown) => {
        calls.push(call)
        return Promise.resolve(o.answer?.(call) ?? { data: null, error: null }).then(resolve)
      },
    }
    return builder
  }
  const client = {
    from,
    rpc: async (fn: string) => (rpcs.push(fn), o.rpc ?? { data: null, error: null }),
    auth: { getUser: async () => ({ data: { user: o.signedIn === false ? null : { id: USER } }, error: null }) },
  }
  return { client: client as unknown as UserClient, calls, rpcs }
}

describe("loadRomaConversations", () => {
  it("lists newest first with each plan's kind; a failed kind read shows questions", async () => {
    const list = [
      { id: C1, title: "Trip to Goa", last_message_at: "2026-11-28T10:00:00Z" },
      { id: C2, title: "A bike", last_message_at: "2026-11-27T10:00:00Z" },
      { id: C3, title: "Food spend", last_message_at: "2026-11-26T10:00:00Z" },
    ]
    const plans = [
      { conversation_id: C1, kind: "trip" },
      { conversation_id: C2, kind: "purchase" },
    ]
    const { client, calls } = fakeClient({ answer: (c) => ({ data: c.table === "ai_conversations" ? list : plans, error: null }) })
    expect(await loadRomaConversations(client)).toEqual([
      { id: C1, title: "Trip to Goa", lastMessageAt: "2026-11-28T10:00:00Z", kind: "trip" },
      { id: C2, title: "A bike", lastMessageAt: "2026-11-27T10:00:00Z", kind: "purchase" },
      { id: C3, title: "Food spend", lastMessageAt: "2026-11-26T10:00:00Z", kind: "question" },
    ])
    expect(calls[0]?.filters).toContainEqual(["limit", 50])
    expect(calls[1]?.filters).toContainEqual(["in conversation_id", [C1, C2, C3]])

    const failedKinds = fakeClient({ answer: (c) => (c.table === "ai_conversations" ? { data: list, error: null } : { data: null, error: { code: "x", message: "x" } }) })
    expect((await loadRomaConversations(failedKinds.client))?.map((c) => c.kind)).toEqual(["question", "question", "question"])
  })

  it("reads no plans for an empty list, and is null when the list fails", async () => {
    const empty = fakeClient({ answer: () => ({ data: [], error: null }) })
    expect(await loadRomaConversations(empty.client)).toEqual([])
    expect(empty.calls).toHaveLength(1)
    const failed = fakeClient({ answer: () => ({ data: null, error: { code: "x", message: "x" } }) })
    expect(await loadRomaConversations(failed.client)).toBeNull()
  })
})

describe("deleting conversations", () => {
  it("deletes one by id, refusing a non-uuid unsent and a signed-out caller", async () => {
    const one = fakeClient()
    expect(await deleteRomaConversation(one.client, C1)).toEqual({ ok: true })
    expect(one.calls).toEqual([{ table: "ai_conversations", op: "delete", filters: [["id", C1]] }])

    const bad = fakeClient()
    expect(await deleteRomaConversation(bad.client, "1; drop")).toEqual({ ok: false })
    expect(bad.calls).toHaveLength(0)

    expect(await deleteRomaConversation(fakeClient({ signedIn: false }).client, C1)).toEqual({ ok: false })
    expect(await deleteRomaConversation(fakeClient({ answer: () => ({ data: null, error: { code: "x", message: "x" } }) }).client, C1)).toEqual({ ok: false })
  })

  it("deletes all of the caller's own", async () => {
    const all = fakeClient()
    expect(await deleteAllRomaConversations(all.client)).toEqual({ ok: true })
    expect(all.calls).toEqual([{ table: "ai_conversations", op: "delete", filters: [["user_id", USER]] }])
    expect(await deleteAllRomaConversations(fakeClient({ signedIn: false }).client)).toEqual({ ok: false })
  })
})

describe("loadRomaLookupsLeft", () => {
  it("says disabled without asking when web lookups are off", async () => {
    const off = fakeClient()
    expect(await loadRomaLookupsLeft(off.client, false)).toEqual({ outcome: "disabled", credits: 0, limitedBy: null })
    expect(off.rpcs).toHaveLength(0)
  })

  it("reads roma_search_remaining, and is null when it can't be read or isn't the expected shape", async () => {
    const ok = fakeClient({ rpc: { data: [{ outcome: "daily_limit", credits: 0, limited_by: "day" }], error: null } })
    expect(await loadRomaLookupsLeft(ok.client)).toEqual({ outcome: "daily_limit", credits: 0, limitedBy: "day" })
    expect(ok.rpcs).toEqual(["roma_search_remaining"])
    expect(await loadRomaLookupsLeft(fakeClient({ rpc: { data: null, error: { code: "x", message: "x" } } }).client)).toBeNull()
    expect(await loadRomaLookupsLeft(fakeClient({ rpc: { data: [{ outcome: "weird", credits: -1, limited_by: null }], error: null } }).client)).toBeNull()
    expect(await loadRomaLookupsLeft(fakeClient({ signedIn: false }).client)).toBeNull()
  })
})

describe("loadRomaConversationTurns", () => {
  const rows = [
    { id: "m1", question: "What did I spend this month?", answer: "You spent ₹400 from 2026-11-01 to 2026-11-29, across 1 expenses.", periods: ["[2026-11-01,2026-11-30)"], tools: ["spending_summary"] },
    { id: "m2", question: "What is a PPF?", answer: "A PPF is a savings scheme.", periods: [], tools: ["knowledge_search"] },
  ]

  it("reads the caller's turns oldest first, in readable words, with periods and basis", async () => {
    const { client, calls } = fakeClient({ answer: (c) => ({ data: c.table === "ai_conversations" ? { id: C1 } : rows, error: null }) })
    const turns = await loadRomaConversationTurns(client, C1)
    expect(turns).not.toBe("error")
    expect(turns).toEqual([
      {
        id: "m1",
        question: "What did I spend this month?",
        answer: expect.objectContaining({
          answer: "You spent ₹400 from 1 Nov to 29 Nov 2026, across 1 expense.",
          periods: [{ from: "2026-11-01", to: "2026-11-29" }],
          basis: { records: true, knowledge: false, calculated: false },
          conversationId: C1,
          saved: true,
        }),
      },
      { id: "m2", question: "What is a PPF?", answer: expect.objectContaining({ periods: [], basis: { records: false, knowledge: true, calculated: false } }) },
    ])
    expect(calls.find((c) => c.table === "ai_messages")?.filters).toContainEqual(["conversation_id", C1])
  })

  it("is null for a conversation that isn't the caller's (or a bad id), and \"error\" when unreadable", async () => {
    const none = fakeClient({ answer: (c) => ({ data: c.table === "ai_conversations" ? null : [], error: null }) })
    expect(await loadRomaConversationTurns(none.client, C2)).toBeNull()
    const bad = fakeClient()
    expect(await loadRomaConversationTurns(bad.client, "not-a-uuid")).toBeNull()
    expect(bad.calls).toHaveLength(0)
    const broken = fakeClient({ answer: () => ({ data: null, error: { code: "500", message: "down" } }) })
    expect(await loadRomaConversationTurns(broken.client, C1)).toBe("error")
  })
})
