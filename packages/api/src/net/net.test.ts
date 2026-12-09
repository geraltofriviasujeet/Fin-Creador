import { describe, expect, it, vi } from "vitest"
import type { UserClient } from "../income/client"
import { failedOperation } from "../signals"
import { withAbortSignal, withReadRetry } from "./index"

const NO_WAIT = { delayMs: 0, jitterMs: 0, random: () => 0 }
const answer = (status: number) => new Response(status === 200 ? "[]" : "{}", { status })

function fakeFetch(statuses: number[]) {
  const seen: string[] = []
  const fn = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
    seen.push(init?.method ?? "GET")
    return answer(statuses.shift() ?? 200)
  })
  return { fn: fn as unknown as typeof fetch, seen }
}

describe("withReadRetry", () => {
  it.each([502, 503, 504])("retries a GET once on %i", async (status) => {
    const f = fakeFetch([status, 200])
    const r = await withReadRetry(f.fn, NO_WAIT)("https://x.test/rest/v1/rpc/home_summary", { method: "GET" })
    expect(r.status).toBe(200)
    expect(f.seen).toEqual(["GET", "GET"])
  })

  it("retries only once: a second 504 is returned", async () => {
    const f = fakeFetch([504, 504, 200])
    const r = await withReadRetry(f.fn, NO_WAIT)("https://x.test/rest/v1/accounts", {})
    expect(r.status).toBe(504)
    expect(f.seen).toHaveLength(2)
  })

  it.each(["POST", "PATCH", "PUT", "DELETE"])("never retries a write (%s)", async (method) => {
    const f = fakeFetch([504, 200])
    const r = await withReadRetry(f.fn, NO_WAIT)("https://x.test/rest/v1/rpc/post_recurring", { method })
    expect(r.status).toBe(504)
    expect(f.seen).toEqual([method])
  })

  it.each([400, 401, 404, 500])("does not retry a %i (an answer, not a gateway timeout)", async (status) => {
    const f = fakeFetch([status, 200])
    expect((await withReadRetry(f.fn, NO_WAIT)("https://x.test/rest/v1/accounts")).status).toBe(status)
    expect(f.seen).toHaveLength(1)
  })

  it("waits about 500 ms plus jitter before the retry", async () => {
    vi.useFakeTimers()
    try {
      const f = fakeFetch([504, 200])
      const pending = withReadRetry(f.fn, { delayMs: 500, jitterMs: 250, random: () => 0.5 })("https://x.test/rest/v1/accounts")
      await vi.advanceTimersByTimeAsync(624)
      expect(f.seen).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(1)
      expect((await pending).status).toBe(200)
      expect(f.seen).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it("does not retry a request that was cancelled", async () => {
    const controller = new AbortController()
    const f = fakeFetch([504, 200])
    const pending = withReadRetry(f.fn, { delayMs: 10_000, jitterMs: 0, random: () => 0 })("https://x.test/rest/v1/accounts", { signal: controller.signal })
    controller.abort()
    expect((await pending).status).toBe(504)
    expect(f.seen).toHaveLength(1)
  })
})

describe("failedOperation for reads", () => {
  it("logs a database function read only when it ends in a server error", () => {
    expect(failedOperation("https://x.test/rest/v1/rpc/user_local_today?p_user_id=u", "GET", 504)).toBe("user_local_today")
    expect(failedOperation("https://x.test/rest/v1/rpc/home_summary", "GET", 400)).toBeNull()
    expect(failedOperation("https://x.test/rest/v1/accounts?select=id", "GET", 504)).toBeNull()
    expect(failedOperation("https://x.test/rest/v1/rpc/save_expense", "POST", 400)).toBe("save_expense")
  })
})

describe("withAbortSignal", () => {
  function fakeClient() {
    const signals: (AbortSignal | null)[] = []
    const builder = () => {
      const b = {
        signal: null as AbortSignal | null,
        eq: () => b,
        abortSignal: (s: AbortSignal) => ((b.signal = s), signals.push(s), b),
      }
      return b
    }
    const auth = { getSession: async () => ({ data: { session: null } }) }
    const client = {
      auth,
      from: () => ({ select: () => builder(), insert: () => builder(), schema: "public" }),
      rpc: () => builder(),
      channel: function (this: unknown) {
        return this
      },
    }
    return { client: client as unknown as UserClient, signals, auth }
  }

  it("ties every table read and database function call to the signal", () => {
    const { client, signals } = fakeClient()
    const controller = new AbortController()
    const scoped = withAbortSignal(client, controller.signal)
    scoped.from("accounts").select("id").eq("id", "x")
    scoped.rpc("home_summary", undefined, { get: true })
    expect(signals).toEqual([controller.signal, controller.signal])
  })

  it("keeps the same auth (session reads are unchanged) and other members", () => {
    const { client, auth } = fakeClient()
    const scoped = withAbortSignal(client, new AbortController().signal)
    expect(scoped.auth).toBe(auth)
    expect((scoped.from("accounts") as unknown as { schema: string }).schema).toBe("public")
    expect((scoped as unknown as { channel: () => unknown }).channel()).toBe(client)
  })
})
