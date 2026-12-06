import { createPrivateKey, sign } from "node:crypto"

// Sign in with Apple token revocation (14.3). Apple requires an app that offers Sign in with
// Apple to revoke the person's Apple tokens when they delete their account. The phone signs the
// person in with Apple again and sends the fresh authorization code; here it is exchanged at
// Apple's /auth/token for the person's tokens, the Apple user it belongs to is checked, and the
// refresh token is revoked at /auth/revoke. Nothing is stored. Framework-free so every outcome
// is tested (apple-revoke.test.ts); the route supplies fetch and the environment.
//
// Server-only variables (never NEXT_PUBLIC_), set on Vercel (docs/ios-release.md):
//   APPLE_TEAM_ID       10 characters, the Apple developer team
//   APPLE_KEY_ID        10 characters, the Sign in with Apple key's ID
//   APPLE_PRIVATE_KEY   the key's .p8 contents (PEM; "\n" escapes accepted)
//   APPLE_CLIENT_ID     the app's bundle ID, com.fincreador.app (default)
//
// The code, the tokens and the key are never logged, put in an error or returned.

export const APPLE_ISSUER = "https://appleid.apple.com"
const DEFAULT_CLIENT_ID = "com.fincreador.app"

export type AppleConfig = { teamId: string; keyId: string; privateKey: string; clientId: string }

const TEN = /^[A-Z0-9]{10}$/

/** The Apple key settings, or null when any is missing or malformed (deletion then stops). */
export function readAppleConfig(env: Record<string, string | undefined>): AppleConfig | null {
  const teamId = env.APPLE_TEAM_ID?.trim() ?? ""
  const keyId = env.APPLE_KEY_ID?.trim() ?? ""
  const privateKey = (env.APPLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim()
  const clientId = env.APPLE_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID
  if (!TEN.test(teamId) || !TEN.test(keyId) || !privateKey.includes("PRIVATE KEY")) return null
  return { teamId, keyId, privateKey, clientId }
}

const b64url = (value: string | Buffer) => Buffer.from(value).toString("base64url")

/** The client secret Apple asks for: an ES256 JWT signed with the key, valid for 5 minutes. */
export function appleClientSecret(config: AppleConfig, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: "ES256", kid: config.keyId }))
  const claims = b64url(JSON.stringify({ iss: config.teamId, iat: nowSeconds, exp: nowSeconds + 300, aud: APPLE_ISSUER, sub: config.clientId }))
  const input = `${header}.${claims}`
  const signature = sign("sha256", Buffer.from(input), { key: createPrivateKey(config.privateKey), dsaEncoding: "ieee-p1363" })
  return `${input}.${b64url(signature)}`
}

/** The `sub` claim of an id_token received straight from Apple over TLS (not re-verified). */
function idTokenSubject(idToken: unknown): string | null {
  if (typeof idToken !== "string") return null
  const payload = idToken.split(".")[1]
  if (!payload) return null
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
    const sub = typeof claims === "object" && claims !== null ? (claims as { sub?: unknown }).sub : null
    return typeof sub === "string" && sub ? sub : null
  } catch {
    return null
  }
}

export type RevokeOutcome =
  | { ok: true }
  /** The code was refused (expired, used, or for another app): sign in with Apple again. */
  | { ok: false; reason: "invalid_code" }
  /** The code belongs to a different Apple ID than the account being deleted. */
  | { ok: false; reason: "wrong_account" }
  /** Apple couldn't be reached or answered with an error. */
  | { ok: false; reason: "apple_unavailable" }

type Fetch = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

async function post(fetcher: Fetch, path: string, form: Record<string, string>) {
  return fetcher(`${APPLE_ISSUER}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(10_000),
  })
}

/**
 * Exchanges the authorization code, checks it is `expectedSubject`'s, and revokes the refresh
 * token (or the access token when Apple gave no refresh token).
 */
export async function revokeAppleTokens(
  deps: { config: AppleConfig; fetch: Fetch; now?: number },
  authorizationCode: string,
  expectedSubject: string,
): Promise<RevokeOutcome> {
  const clientSecret = appleClientSecret(deps.config, deps.now)
  const client = { client_id: deps.config.clientId, client_secret: clientSecret }
  try {
    const tokenResponse = await post(deps.fetch, "/auth/token", { ...client, grant_type: "authorization_code", code: authorizationCode })
    const body = (await tokenResponse.json().catch(() => null)) as Record<string, unknown> | null
    if (!tokenResponse.ok) return tokenResponse.status === 400 ? { ok: false, reason: "invalid_code" } : { ok: false, reason: "apple_unavailable" }
    if (idTokenSubject(body?.id_token) !== expectedSubject) return { ok: false, reason: "wrong_account" }

    const refresh = typeof body?.refresh_token === "string" ? body.refresh_token : null
    const access = typeof body?.access_token === "string" ? body.access_token : null
    const token = refresh ?? access
    if (!token) return { ok: false, reason: "apple_unavailable" }
    const revoke = await post(deps.fetch, "/auth/revoke", { ...client, token, token_type_hint: refresh ? "refresh_token" : "access_token" })
    return revoke.ok ? { ok: true } : { ok: false, reason: "apple_unavailable" }
  } catch {
    return { ok: false, reason: "apple_unavailable" }
  }
}
