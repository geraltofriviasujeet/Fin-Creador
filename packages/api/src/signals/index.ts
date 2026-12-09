import type { AppPlatform } from "@fin-creador/schemas"
import type { UserClient } from "../income/client"

// Usage and failure signals (14.0e, migration 20261204180000_app_signals.sql), shared by web and
// mobile. Only the platform, the app version, where it failed and the error code are sent:
// never amounts, names, notes, account numbers, statement content or Roma text.

export type AppInfo = { platform: AppPlatform; appVersion: string }

const VERSION = /^[0-9A-Za-z.+-]{1,32}$/
const SCREEN = /^[a-z][a-z0-9_]{0,59}$/
const CODE = /^[A-Za-z0-9_]{1,40}$/

const safeVersion = (v: string) => (VERSION.test(v) ? v : "unknown")

/** Origin, path and query of an http(s) URL. A pattern, not URL: Hermes' URL has no pathname or searchParams. */
const URL_PARTS = /^(https?:\/\/[^/?#]+)(\/[^?#]*)?(?:\?([^#]*))?/
function urlParts(url: string): { origin: string; path: string; query: string } | null {
  const m = URL_PARTS.exec(url)
  return m ? { origin: m[1]!, path: m[2] ?? "/", query: m[3] ?? "" } : null
}

/**
 * Where a failed Supabase request was going, or null when it isn't one to log. Writes (POST,
 * PATCH, PUT, DELETE): the table or database function; reads only when a database function
 * called by GET got a server error (5xx: after the one retry, so timeouts stay visible); for
 * Auth, sign-in, sign-up and password reset only (not token refreshes or sign-out). Only the
 * path is read, never the query string or the body.
 */
export function failedOperation(url: string, method: string, status = 0): string | null {
  const parts = urlParts(url)
  if (!parts) return null
  const path = parts.path
  const grant = /(?:^|&)grant_type=([a-z_]+)(?:&|$)/.exec(parts.query)?.[1] ?? null
  const verb = method.toUpperCase()
  const auth = /^\/auth\/v1\/(token|signup|recover|otp)$/.exec(path)
  if (auth && verb === "POST") {
    if (auth[1] === "signup") return "sign_up"
    if (auth[1] === "recover") return "password_reset"
    if (auth[1] === "otp") return "sign_in_otp"
    if (grant === "password") return "sign_in"
    if (grant === "pkce" || grant === "id_token") return "sign_in_google"
    return null
  }
  if (verb === "GET" || verb === "HEAD") {
    if (status < 500) return null
    return /^\/rest\/v1\/rpc\/([a-z][a-z0-9_]{0,59})$/.exec(path)?.[1] ?? null
  }
  const rest = /^\/rest\/v1\/(?:rpc\/)?([a-z][a-z0-9_]{0,59})$/.exec(path)
  if (!rest) return null
  // The signal functions themselves are never logged (no loop).
  if (rest[1] === "log_client_error" || rest[1] === "note_app_open") return null
  return rest[1]!
}

/** The error code of a failed response: our FC code, a Postgres code or Auth's short name. Never its message. */
export async function failureCode(response: Response): Promise<string> {
  try {
    const body: unknown = await response.clone().json()
    if (body && typeof body === "object") {
      const b = body as Record<string, unknown>
      for (const key of ["code", "error_code", "error"]) {
        const v = b[key]
        if (typeof v === "string" && CODE.test(v)) return v
      }
    }
  } catch {
    // Not JSON: fall back to the status.
  }
  return `http_${response.status}`
}

type LogRow = { platform: AppPlatform; appVersion: string; screen: string; code: string }

function rpcBody(row: LogRow): string {
  return JSON.stringify({ p_platform: row.platform, p_app_version: safeVersion(row.appVersion), p_screen: row.screen, p_error_code: row.code })
}

/**
 * A fetch for the Supabase client that logs each failed write, sign-in or sign-up as one
 * client_errors row, with the same keys and session as the request that failed (so the row
 * carries the person's id, or none when signed out). Waits at most 2 s for the log; a log that
 * fails is dropped, and the original response is always returned unchanged.
 */
export function withFailureLog(baseFetch: typeof fetch, app: AppInfo): typeof fetch {
  return async (input, init) => {
    const response = await baseFetch(input, init)
    if (response.ok) return response
    const request = typeof Request !== "undefined" && input instanceof Request ? input : null
    const url = request ? request.url : String(input)
    const screen = failedOperation(url, init?.method ?? request?.method ?? "GET", response.status)
    if (!screen) return response
    try {
      const code = await failureCode(response)
      const headers = new Headers(init?.headers ?? request?.headers)
      const keep = new Headers({ "Content-Type": "application/json" })
      for (const name of ["apikey", "authorization"]) {
        const v = headers.get(name)
        if (v) keep.set(name, v)
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 2000)
      try {
        await baseFetch(`${urlParts(url)!.origin}/rest/v1/rpc/log_client_error`, {
          method: "POST",
          headers: keep,
          body: rpcBody({ ...app, screen, code }),
          signal: controller.signal,
        })
      } finally {
        clearTimeout(timer)
      }
    } catch {
      // Logging never breaks the app.
    }
    return response
  }
}

/** Logs one failure that isn't a Supabase request (a Roma reply). Never throws. */
export async function logClientError(supabase: UserClient, app: AppInfo, screen: string, code: string): Promise<void> {
  if (!SCREEN.test(screen)) return
  try {
    await supabase.rpc("log_client_error", {
      p_platform: app.platform,
      p_app_version: safeVersion(app.appVersion),
      p_screen: screen,
      p_error_code: CODE.test(code) ? code : "unknown",
    })
  } catch {
    // Logging never breaks the app.
  }
}

/** Phone only (15a-2c): whether app lock is on, and whether any reminder is on with notifications allowed. Nothing else. */
export type AppSettingsSignal = { appLockOn: boolean; remindersOn: boolean }

/**
 * Records that the app was opened today (the database keeps one row per day per platform), with
 * the phone's two settings when given. Never throws.
 */
export async function noteAppOpen(supabase: UserClient, app: AppInfo, settings?: AppSettingsSignal): Promise<boolean> {
  try {
    const { error } = await supabase.rpc("note_app_open", {
      p_platform: app.platform,
      p_app_version: safeVersion(app.appVersion),
      ...(settings ? { p_app_lock_on: settings.appLockOn, p_reminders_on: settings.remindersOn } : {}),
    })
    return !error
  } catch {
    return false
  }
}

/**
 * The code to log for a Roma request that didn't give an answer, or null when there is nothing
 * to log: offline (the log couldn't be sent either), signed out, or Roma switched off.
 */
export function romaFailureToLog(kind: string, code?: string): string | null {
  if (kind === "answer" || kind === "offline" || kind === "signed_out") return null
  if (kind !== "refused" && kind !== "error") return kind
  if (!code || code === "signed_out" || code === "not_enabled" || code === "off") return null
  return code
}

/**
 * The device's day (YYYY-MM-DD), only to call note_app_open at most once a day from a device;
 * the database decides the day it records (the person's time zone). No Intl: Hermes-safe.
 */
export function deviceDay(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * What a device remembers after noting an app open: the day and the build. Another open with
 * the same stamp sends nothing; a new day or a new build the same day sends again (the database
 * then adds the day's row or updates its version).
 */
export function appOpenStamp(appVersion: string, now: Date = new Date()): string {
  return `${deviceDay(now)}:${appVersion}`
}
