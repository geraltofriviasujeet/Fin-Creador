import { afterEach, describe, expect, it, vi } from "vitest"
import { type ChatAuthDeps, authenticateChat } from "./chat-auth"

// POST /api/ai/chat's caller check (13d): each case the route can meet, with real Request
// headers. The route returns 401 for "unauthorized", 403 for "forbidden", and runs the chat as
// the returned client's user otherwise (a cookie request without a user gets handleChat's 401).

const ORIGIN = "https://app.example.test"
const USER_ID = "11111111-1111-4111-8111-111111111111"
const PUBLISHABLE = "sb_publishable_test_key"

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url")
const jwt = (claims: object) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.c2lnbmF0dXJl`
const USER_TOKEN = jwt({ sub: USER_ID, role: "authenticated", exp: 4_102_444_800 })
const ANON_JWT = jwt({ role: "anon", iss: "supabase" })
const SERVICE_JWT = jwt({ role: "service_role", iss: "supabase" })

type Client = { name: string }
const bearerClient: Client = { name: "bearer" }
const cookieClient: Client = { name: "cookie" }

function deps(o: { validToken?: string; cookieUser?: boolean } = {}) {
  const verifyBearer = vi.fn<ChatAuthDeps<Client>["verifyBearer"]>(async (token) =>
    token === (o.validToken ?? USER_TOKEN) ? { client: bearerClient, user: { id: USER_ID, email: "person@example.test" } } : null,
  )
  const cookieSession = vi.fn<ChatAuthDeps<Client>["cookieSession"]>(async () => ({ client: cookieClient, user: o.cookieUser ? { id: USER_ID } : null }))
  return { publishableKey: PUBLISHABLE, verifyBearer, cookieSession }
}

const headers = (h: Record<string, string>) => new Request(`${ORIGIN}/api/ai/chat`, { method: "POST", headers: h }).headers

describe("authenticateChat", () => {
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
  afterEach(() => {
    // Nothing about the token or the header is ever logged, whatever the outcome.
    for (const spy of logs) {
      for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toMatch(/Bearer|eyJ|c2lnbmF0dXJl|sb_publishable/)
      spy.mockClear()
    }
  })

  it("accepts a valid user access token, verified by getUser, with no origin check", async () => {
    const d = deps()
    const who = await authenticateChat(headers({ authorization: `Bearer ${USER_TOKEN}` }), ORIGIN, d)
    expect(who).toEqual({ outcome: "bearer", client: bearerClient, user: { id: USER_ID, email: "person@example.test" }, accessToken: USER_TOKEN })
    expect(d.verifyBearer).toHaveBeenCalledWith(USER_TOKEN)
    expect(d.cookieSession).not.toHaveBeenCalled()
  })

  it("takes the scheme in any case", async () => {
    expect((await authenticateChat(headers({ authorization: `bearer ${USER_TOKEN}` }), ORIGIN, deps())).outcome).toBe("bearer")
  })

  it("refuses a bad or expired token (getUser says no) without falling back to the cookie", async () => {
    const d = deps({ validToken: "other", cookieUser: true })
    const who = await authenticateChat(headers({ authorization: `Bearer ${USER_TOKEN}`, origin: ORIGIN }), ORIGIN, d)
    expect(who).toEqual({ outcome: "unauthorized" })
    expect(d.cookieSession).not.toHaveBeenCalled()
  })

  it("refuses when verifying the token throws", async () => {
    const d = deps()
    d.verifyBearer.mockRejectedValueOnce(new Error("network"))
    expect(await authenticateChat(headers({ authorization: `Bearer ${USER_TOKEN}` }), ORIGIN, d)).toEqual({ outcome: "unauthorized" })
  })

  it("refuses a token verified for a different user than its subject", async () => {
    const d = deps()
    d.verifyBearer.mockResolvedValueOnce({ client: bearerClient, user: { id: "22222222-2222-4222-8222-222222222222" } })
    expect(await authenticateChat(headers({ authorization: `Bearer ${USER_TOKEN}` }), ORIGIN, d)).toEqual({ outcome: "unauthorized" })
  })

  it.each([
    ["the publishable key", PUBLISHABLE],
    ["the legacy anon JWT", ANON_JWT],
    ["a service-role JWT", SERVICE_JWT],
    ["a JWT with no subject", jwt({ role: "authenticated" })],
    ["a token that isn't a JWT", "not-a-jwt"],
    ["a JWT whose claims aren't JSON", "aGVhZA.bm90LWpzb24.c2ln"],
  ])("refuses %s unsent to Supabase Auth", async (_, token) => {
    const d = deps({ validToken: token })
    expect(await authenticateChat(headers({ authorization: `Bearer ${token}` }), ORIGIN, d)).toEqual({ outcome: "unauthorized" })
    expect(d.verifyBearer).not.toHaveBeenCalled()
  })

  it.each([["Basic dXNlcjpwYXNz"], [USER_TOKEN], ["Bearer"], ["Bearer  "], [""]])("refuses the header %j", async (value) => {
    const d = deps({ cookieUser: true })
    expect(await authenticateChat(headers({ authorization: value, origin: ORIGIN }), ORIGIN, d)).toEqual({ outcome: "unauthorized" })
    expect(d.cookieSession).not.toHaveBeenCalled()
  })

  it("lets the bearer win when a cookie session is there too", async () => {
    const d = deps({ cookieUser: true })
    const who = await authenticateChat(headers({ authorization: `Bearer ${USER_TOKEN}`, origin: "https://elsewhere.example.test" }), ORIGIN, d)
    expect(who.outcome).toBe("bearer")
    expect(d.cookieSession).not.toHaveBeenCalled()
  })

  it("passes a request with no auth on as signed out (handleChat answers 401)", async () => {
    const d = deps()
    expect(await authenticateChat(headers({ origin: ORIGIN }), ORIGIN, d)).toEqual({ outcome: "cookie", client: cookieClient, user: null })
    expect(d.verifyBearer).not.toHaveBeenCalled()
  })

  it("accepts a cookie session from the same origin", async () => {
    const who = await authenticateChat(headers({ origin: ORIGIN }), ORIGIN, deps({ cookieUser: true }))
    expect(who).toEqual({ outcome: "cookie", client: cookieClient, user: { id: USER_ID } })
  })

  it.each([["another site", { origin: "https://elsewhere.example.test" }], ["no origin", {}]])(
    "refuses a cookie session from %s (403, unchanged)",
    async (_, h: Record<string, string>) => {
      expect(await authenticateChat(headers(h), ORIGIN, deps({ cookieUser: true }))).toEqual({ outcome: "forbidden" })
    },
  )
})
