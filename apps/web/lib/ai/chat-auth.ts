// Who is asking Roma (Sprint 13d): POST /api/ai/chat takes the web's session cookie or, for the
// phone, `Authorization: Bearer <access token>`. Framework-free so every case is tested
// (chat-auth.test.ts); the route supplies the two ways of getting a verified user.
//
// - A request with an Authorization header is judged on that header alone (bearer wins over a
//   cookie). It must be `Bearer <JWT>` whose claims say a signed-in user (role
//   "authenticated" with a subject), never the publishable/anon key, and the token must be
//   verified by Supabase Auth (getUser) for that same user. Anything else is 401; it never
//   falls back to the cookie. No origin check: a cross-site page can't attach the token.
// - Without the header, the cookie path is unchanged: getUser on the session, and a signed-in
//   request from another origin is refused (403). A signed-out one goes on to handleChat, which
//   answers 401 as before.
//
// The token and the header are never logged, put in an error or returned in a response.

export type VerifiedUser = { id: string; email?: string | null }

export type ChatAuthDeps<C> = {
  /** The publishable (or anon) key: never accepted as a user's token. */
  publishableKey: string
  /** A client that runs as the token's user, and the user Supabase Auth verifies it for; null when it doesn't. */
  verifyBearer: (token: string) => Promise<{ client: C; user: VerifiedUser } | null>
  /** The cookie session's client and its getUser result. */
  cookieSession: () => Promise<{ client: C; user: VerifiedUser | null }>
}

export type ChatAuth<C> =
  | { outcome: "bearer"; client: C; user: VerifiedUser; accessToken: string }
  | { outcome: "cookie"; client: C; user: VerifiedUser | null }
  | { outcome: "forbidden" }
  | { outcome: "unauthorized" }

const BEARER = /^Bearer ([A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+)$/i

/** The JWT's subject when its (unverified) claims say a signed-in user; anything else, null. */
function userSubject(payload: string): string | null {
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))
    if (typeof claims !== "object" || claims === null) return null
    const { role, sub } = claims as { role?: unknown; sub?: unknown }
    return role === "authenticated" && typeof sub === "string" && sub.length > 0 ? sub : null
  } catch {
    return null
  }
}

export async function authenticateChat<C>(headers: Headers, expectedOrigin: string, deps: ChatAuthDeps<C>): Promise<ChatAuth<C>> {
  const header = headers.get("authorization")
  if (header !== null) {
    const match = BEARER.exec(header.trim())
    if (!match) return { outcome: "unauthorized" }
    const [, token = "", payload = ""] = match
    if (token === deps.publishableKey) return { outcome: "unauthorized" }
    // The claims are only a pre-check (anon and service-role JWTs stop here, unsent); getUser decides.
    const subject = userSubject(payload)
    if (!subject) return { outcome: "unauthorized" }
    const verified = await deps.verifyBearer(token).catch(() => null)
    if (!verified || verified.user.id !== subject) return { outcome: "unauthorized" }
    return { outcome: "bearer", client: verified.client, user: verified.user, accessToken: token }
  }

  // Same-site requests only (cookies carry the session): another site can't spend the budget.
  const session = await deps.cookieSession()
  if (session.user && headers.get("origin") !== expectedOrigin) return { outcome: "forbidden" }
  return { outcome: "cookie", client: session.client, user: session.user }
}
