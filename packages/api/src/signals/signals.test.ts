import { describe, expect, it } from "vitest"
import type { UserClient } from "../income/client"
import { failedOperation, failureCode, logClientError, noteAppOpen, appOpenStamp, deviceDay, romaFailureToLog, withFailureLog } from "./index"

const BASE = "https://demo-project.supabase.co"
const app = { platform: "android" as const, appVersion: "1.0.0" }

type Call = { url: string; init?: RequestInit }

/** A fetch that answers each call with the next response and records every call. */
function fakeFetch(...responses: Response[]) {
  const calls: Call[] = []
  const fn = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    calls.push({ url: String(input), ...(init ? { init } : {}) })
    return responses.shift() ?? new Response("{}", { status: 200 })
  }) as typeof fetch
  return { fn, calls }
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

describe("failedOperation", () => {
  it("names the table or function of a write, never the query", () => {
    expect(failedOperation(`${BASE}/rest/v1/rpc/record_transaction`, "POST")).toBe("record_transaction")
    expect(failedOperation(`${BASE}/rest/v1/profiles?id=eq.11111111-1111-4111-8111-111111111111`, "PATCH")).toBe("profiles")
    expect(failedOperation(`${BASE}/rest/v1/feedback?columns=%22message%22`, "POST")).toBe("feedback")
  })

  it("skips reads, the signal functions and other services", () => {
    expect(failedOperation(`${BASE}/rest/v1/transactions?select=*`, "GET")).toBeNull()
    expect(failedOperation(`${BASE}/rest/v1/rpc/log_client_error`, "POST")).toBeNull()
    expect(failedOperation(`${BASE}/rest/v1/rpc/note_app_open`, "POST")).toBeNull()
    expect(failedOperation(`${BASE}/storage/v1/object/x`, "POST")).toBeNull()
    expect(failedOperation("not a url", "POST")).toBeNull()
  })

  it("names sign-in, sign-up and password reset, not token refreshes or sign-out", () => {
    expect(failedOperation(`${BASE}/auth/v1/token?grant_type=password`, "POST")).toBe("sign_in")
    expect(failedOperation(`${BASE}/auth/v1/token?grant_type=pkce`, "POST")).toBe("sign_in_google")
    expect(failedOperation(`${BASE}/auth/v1/signup`, "POST")).toBe("sign_up")
    expect(failedOperation(`${BASE}/auth/v1/recover`, "POST")).toBe("password_reset")
    expect(failedOperation(`${BASE}/auth/v1/token?grant_type=refresh_token`, "POST")).toBeNull()
    expect(failedOperation(`${BASE}/auth/v1/logout`, "POST")).toBeNull()
  })
})

describe("failureCode", () => {
  it("takes our FC code, a Postgres code or Auth's short name, never the message", async () => {
    expect(await failureCode(json(400, { code: "FC035", message: "Account HDFC ··4821 is short by 2500", details: "250000" }))).toBe("FC035")
    expect(await failureCode(json(409, { code: "23505", message: "duplicate" }))).toBe("23505")
    expect(await failureCode(json(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }))).toBe("invalid_credentials")
  })

  it("falls back to the status for anything else", async () => {
    expect(await failureCode(new Response("<html>Bad gateway</html>", { status: 502 }))).toBe("http_502")
    expect(await failureCode(json(400, { code: "has spaces and ₹500" }))).toBe("http_400")
  })
})

describe("withFailureLog", () => {
  const personal = { p_amount_minor: 2_500_000, p_note: "Rent to Ramesh, HDFC 123456789012", p_account_id: "acc-1" }
  const headers = { apikey: "sb_publishable_demo", Authorization: "Bearer demo-session", "X-Client-Info": "supabase-js" }

  it("a failed save writes exactly one error row with no personal data", async () => {
    const { fn, calls } = fakeFetch(json(400, { code: "FC035", message: "Account HDFC is short", details: "250000", hint: "Ramesh" }))
    const response = await withFailureLog(fn, app)(`${BASE}/rest/v1/rpc/record_transaction`, { method: "POST", headers, body: JSON.stringify(personal) })

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: "FC035" }) // the caller still reads the original
    const logs = calls.filter((c) => c.url.endsWith("/rpc/log_client_error"))
    expect(logs).toHaveLength(1)
    const sent = String(logs[0]!.init?.body)
    expect(JSON.parse(sent)).toEqual({ p_platform: "android", p_app_version: "1.0.0", p_screen: "record_transaction", p_error_code: "FC035" })
    for (const secret of ["2500000", "Ramesh", "HDFC", "123456789012", "250000", "acc-1", "short"]) expect(sent).not.toContain(secret)
    // Sent as the same person, with nothing else from the request.
    const h = new Headers(logs[0]!.init?.headers)
    expect(h.get("authorization")).toBe("Bearer demo-session")
    expect(h.get("x-client-info")).toBeNull()
  })

  it("logs nothing for a success or a failed read", async () => {
    const { fn, calls } = fakeFetch(json(201, {}), json(500, { code: "XX000" }))
    const logged = withFailureLog(fn, app)
    await logged(`${BASE}/rest/v1/feedback`, { method: "POST", headers })
    await logged(`${BASE}/rest/v1/transactions?select=*`, { method: "GET", headers })
    expect(calls).toHaveLength(2)
  })

  it("logs a failed sign-in without the email", async () => {
    const { fn, calls } = fakeFetch(json(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" }))
    await withFailureLog(fn, { platform: "web", appVersion: "a1b2c3d4e5f6" })(`${BASE}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: "sb_publishable_demo" },
      body: JSON.stringify({ email: "meera@example.test", password: "demo-pass" }),
    })
    expect(calls).toHaveLength(2)
    const sent = String(calls[1]!.init?.body)
    expect(JSON.parse(sent)).toEqual({ p_platform: "web", p_app_version: "a1b2c3d4e5f6", p_screen: "sign_in", p_error_code: "invalid_credentials" })
    expect(sent).not.toContain("meera")
  })

  it("returns the original response when logging fails", async () => {
    let n = 0
    const fn = (async () => {
      n += 1
      if (n === 1) return json(400, { code: "FC076" })
      throw new Error("offline")
    }) as typeof fetch
    const response = await withFailureLog(fn, app)(`${BASE}/rest/v1/feedback`, { method: "POST" })
    expect(response.status).toBe(400)
  })

  it("never sends a free-text version", async () => {
    const { fn, calls } = fakeFetch(json(400, { code: "FC076" }))
    await withFailureLog(fn, { platform: "ios", appVersion: "1.0 (Meera's iPhone)" })(`${BASE}/rest/v1/feedback`, { method: "POST" })
    expect(JSON.parse(String(calls[1]!.init?.body))).toMatchObject({ p_app_version: "unknown" })
  })
})

describe("logClientError and noteAppOpen", () => {
  function fakeClient(error: unknown = null) {
    const rpcs: { fn: string; args: Record<string, unknown> }[] = []
    const client = { rpc: async (fn: string, args: Record<string, unknown>) => (rpcs.push({ fn, args }), { data: null, error }) }
    return { client: client as unknown as UserClient, rpcs }
  }

  it("logs a Roma failure by its short name only", async () => {
    const { client, rpcs } = fakeClient()
    await logClientError(client, app, "roma", "timeout")
    await logClientError(client, app, "roma", "What did I spend on rent?")
    await logClientError(client, app, "Roma screen", "timeout")
    expect(rpcs).toEqual([
      { fn: "log_client_error", args: { p_platform: "android", p_app_version: "1.0.0", p_screen: "roma", p_error_code: "timeout" } },
      { fn: "log_client_error", args: { p_platform: "android", p_app_version: "1.0.0", p_screen: "roma", p_error_code: "unknown" } },
    ])
  })

  it("notes an app open with the platform and version only", async () => {
    const { client, rpcs } = fakeClient()
    expect(await noteAppOpen(client, app)).toBe(true)
    expect(rpcs).toEqual([{ fn: "note_app_open", args: { p_platform: "android", p_app_version: "1.0.0" } }])
    expect(await noteAppOpen(fakeClient({ code: "500" }).client, app)).toBe(false)
  })

  it("sends the phone's two settings only when given (15a-2c)", async () => {
    const { client, rpcs } = fakeClient()
    await noteAppOpen(client, app, { appLockOn: true, remindersOn: false })
    expect(rpcs).toEqual([
      { fn: "note_app_open", args: { p_platform: "android", p_app_version: "1.0.0", p_app_lock_on: true, p_reminders_on: false } },
    ])
  })
})

describe("romaFailureToLog", () => {
  it("logs refusals, timeouts and server failures by name", () => {
    expect(romaFailureToLog("refused", "daily_limit")).toBe("daily_limit")
    expect(romaFailureToLog("error", "unverified")).toBe("unverified")
    expect(romaFailureToLog("timeout")).toBe("timeout")
    expect(romaFailureToLog("server")).toBe("server")
  })

  it("logs nothing for an answer, offline, signed out or Roma switched off", () => {
    for (const [kind, code] of [["answer"], ["offline"], ["signed_out"], ["refused", "signed_out"], ["refused", "not_enabled"], ["error", "off"]] as const) {
      expect(romaFailureToLog(kind, code)).toBeNull()
    }
  })
})

describe("deviceDay", () => {
  it("is the local calendar day", () => {
    expect(deviceDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05")
    expect(deviceDay(new Date(2026, 11, 31, 0, 0))).toBe("2026-12-31")
  })
})

describe("appOpenStamp", () => {
  it("is the same for two opens the same day on the same build", () => {
    expect(appOpenStamp("1.0.0", new Date(2026, 11, 4, 9))).toBe(appOpenStamp("1.0.0", new Date(2026, 11, 4, 22)))
  })

  it("changes for a new build the same day and for the next day", () => {
    const morning = appOpenStamp("1.0.0", new Date(2026, 11, 4, 9))
    expect(appOpenStamp("1.0.1", new Date(2026, 11, 4, 15))).not.toBe(morning)
    expect(appOpenStamp("1.0.0", new Date(2026, 11, 5, 9))).not.toBe(morning)
  })
})
