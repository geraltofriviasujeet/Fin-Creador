import { generateKeyPairSync, verify } from "node:crypto"
import { describe, expect, it, vi } from "vitest"
import { type AppleConfig, appleClientSecret, readAppleConfig, revokeAppleTokens } from "./apple-revoke"

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" })
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString()
const config: AppleConfig = { teamId: "TEAM123456", keyId: "KEY1234567", privateKey: pem, clientId: "com.fincreador.app" }

const idToken = (sub: string) => `x.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.y`

function apple(token: { status?: number; body?: unknown }, revokeStatus = 200) {
  return vi.fn(async (url: string) => {
    if (url.endsWith("/auth/token")) {
      const status = token.status ?? 200
      return { ok: status < 300, status, json: async () => token.body ?? null }
    }
    return { ok: revokeStatus < 300, status: revokeStatus, json: async () => null }
  })
}

const form = (call: unknown[]) => new URLSearchParams((call[1] as { body: string }).body)

describe("readAppleConfig", () => {
  it("reads the four settings, unescapes \\n and defaults the client ID", () => {
    const read = readAppleConfig({ APPLE_TEAM_ID: "TEAM123456", APPLE_KEY_ID: "KEY1234567", APPLE_PRIVATE_KEY: pem.replace(/\n/g, "\\n") })
    expect(read).toEqual({ ...config, privateKey: pem.trim() })
  })

  it("is null when anything is missing or malformed", () => {
    expect(readAppleConfig({})).toBeNull()
    expect(readAppleConfig({ APPLE_TEAM_ID: "short", APPLE_KEY_ID: "KEY1234567", APPLE_PRIVATE_KEY: pem })).toBeNull()
    expect(readAppleConfig({ APPLE_TEAM_ID: "TEAM123456", APPLE_KEY_ID: "KEY1234567", APPLE_PRIVATE_KEY: "nope" })).toBeNull()
  })
})

describe("appleClientSecret", () => {
  it("is an ES256 JWT for Apple, signed with the key, valid for 5 minutes", () => {
    const jwt = appleClientSecret(config, 1_000)
    const [h, c, s] = jwt.split(".") as [string, string, string]
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "ES256", kid: "KEY1234567" })
    expect(JSON.parse(Buffer.from(c, "base64url").toString())).toEqual({
      iss: "TEAM123456",
      iat: 1_000,
      exp: 1_300,
      aud: "https://appleid.apple.com",
      sub: "com.fincreador.app",
    })
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"))).toBe(true)
  })
})

describe("revokeAppleTokens", () => {
  it("exchanges the code, then revokes the refresh token", async () => {
    const fetch = apple({ body: { id_token: idToken("001.abc"), refresh_token: "r1", access_token: "a1" } })
    expect(await revokeAppleTokens({ config, fetch }, "code1", "001.abc")).toEqual({ ok: true })
    expect(fetch).toHaveBeenCalledTimes(2)
    const exchange = form(fetch.mock.calls[0]!)
    expect(exchange.get("grant_type")).toBe("authorization_code")
    expect(exchange.get("code")).toBe("code1")
    expect(exchange.get("client_id")).toBe("com.fincreador.app")
    expect(exchange.get("client_secret")?.split(".")).toHaveLength(3)
    expect(fetch.mock.calls[1]![0]).toBe("https://appleid.apple.com/auth/revoke")
    const revoke = form(fetch.mock.calls[1]!)
    expect(revoke.get("token")).toBe("r1")
    expect(revoke.get("token_type_hint")).toBe("refresh_token")
  })

  it("revokes the access token when Apple gives no refresh token", async () => {
    const fetch = apple({ body: { id_token: idToken("001.abc"), access_token: "a1" } })
    expect(await revokeAppleTokens({ config, fetch }, "code1", "001.abc")).toEqual({ ok: true })
    expect(form(fetch.mock.calls[1]!).get("token_type_hint")).toBe("access_token")
  })

  it("refuses a code for a different Apple ID and revokes nothing", async () => {
    const fetch = apple({ body: { id_token: idToken("001.other"), refresh_token: "r1" } })
    expect(await revokeAppleTokens({ config, fetch }, "code1", "001.abc")).toEqual({ ok: false, reason: "wrong_account" })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("an expired or used code (400) asks for Sign in with Apple again", async () => {
    const fetch = apple({ status: 400, body: { error: "invalid_grant" } })
    expect(await revokeAppleTokens({ config, fetch }, "code1", "001.abc")).toEqual({ ok: false, reason: "invalid_code" })
  })

  it("Apple errors, a failed revoke or no network are apple_unavailable", async () => {
    expect(await revokeAppleTokens({ config, fetch: apple({ status: 500 }) }, "c", "001.abc")).toEqual({ ok: false, reason: "apple_unavailable" })
    const failedRevoke = apple({ body: { id_token: idToken("001.abc"), refresh_token: "r1" } }, 500)
    expect(await revokeAppleTokens({ config, fetch: failedRevoke }, "c", "001.abc")).toEqual({ ok: false, reason: "apple_unavailable" })
    const offline = vi.fn().mockRejectedValue(new Error("offline"))
    expect(await revokeAppleTokens({ config, fetch: offline }, "c", "001.abc")).toEqual({ ok: false, reason: "apple_unavailable" })
  })
})
