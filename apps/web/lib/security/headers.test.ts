import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { REACT_RT_SCRIPT, REACT_SHELL_HASHES, SECURITY_HEADERS, contentSecurityPolicy, newNonce, offlinePagePolicy } from "./headers"

const SUPABASE = "https://abcdefgh.supabase.co"
const directives = (csp: string) => new Map(csp.split("; ").map((d) => { const [name, ...values] = d.split(" "); return [name!, values] }))

describe("Content-Security-Policy (14.6)", () => {
  const csp = directives(contentSecurityPolicy({ nonce: "abc123==", supabaseUrl: `${SUPABASE}/`, dev: false }))

  it("inline scripts need this request's nonce; files only from our origin; no eval or unsafe-inline", () => {
    expect(csp.get("script-src")).toEqual(["'self'", "'nonce-abc123=='", ...REACT_SHELL_HASHES.map((h) => `'${h}'`)])
    expect(csp.get("script-src")).not.toContain("'unsafe-inline'")
    expect(csp.get("script-src")).not.toContain("'unsafe-eval'")
  })

  it("allows React's fixed timing script by its hash", () => {
    expect(REACT_SHELL_HASHES).toContain(`sha256-${createHash("sha256").update(REACT_RT_SCRIPT).digest("base64")}`)
  })

  it("can't be framed, no plugins, no base-tag tricks, no frames", () => {
    expect(csp.get("frame-ancestors")).toEqual(["'none'"])
    expect(csp.get("object-src")).toEqual(["'none'"])
    expect(csp.get("base-uri")).toEqual(["'self'"])
    expect(csp.get("frame-src")).toEqual(["'none'"])
    expect(csp.has("upgrade-insecure-requests")).toBe(true)
  })

  it("connects only to our origin and the Supabase project (https, no wss), forms only to us, Supabase and Google", () => {
    expect(csp.get("connect-src")).toEqual(["'self'", SUPABASE])
    expect(csp.get("form-action")).toEqual(["'self'", SUPABASE, "https://accounts.google.com"])
    expect(csp.get("default-src")).toEqual(["'self'"])
  })

  it("development adds only what React's dev tooling and hot reload need", () => {
    const dev = directives(contentSecurityPolicy({ nonce: "n", supabaseUrl: SUPABASE, dev: true }))
    expect(dev.get("script-src")).toContain("'unsafe-eval'")
    expect(dev.get("connect-src")).toContain("ws:")
    expect(dev.has("upgrade-insecure-requests")).toBe(false)
  })

  it("a fresh, unguessable nonce each time", () => {
    const a = newNonce()
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/)
    expect(newNonce()).not.toBe(a)
  })

  it("the offline page allows only its own script, by hash", async () => {
    const policy = directives(await offlinePagePolicy("console.log(1)"))
    expect(policy.get("script-src")).toEqual([`'sha256-${createHash("sha256").update("console.log(1)").digest("base64")}'`])
    expect(policy.get("frame-ancestors")).toEqual(["'none'"])
  })
})

describe("other security headers", () => {
  it("are the owner's values", () => {
    expect(Object.fromEntries(SECURITY_HEADERS.map((h) => [h.key, h.value]))).toEqual({
      "X-Frame-Options": "DENY",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Content-Type-Options": "nosniff",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    })
  })
})
