import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { connection } from "next/server"
import { type Database, withFailureLog, withReadRetry } from "@fin-creador/api"
import { getPublicEnv } from "@/lib/env"

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Uses the publishable key + the user's session cookies, so every query runs as the
 * signed-in user under RLS. There is deliberately no service-role client in the web app.
 */
export async function createClient() {
  // Auth state is per request and must never be prerendered or cached. supabase-js reads
  // Date.now() (session expiry), which Cache Components only allows after connection().
  await connection()
  const cookieStore = await cookies()
  const env = getPublicEnv()

  return createServerClient<Database>(env.supabaseUrl, env.supabasePublishableKey, {
    // A failed write, sign-in or sign-up is logged as its code only (14.0e, client_errors).
    // A read that hits a gateway timeout (502/503/504) is retried once; writes never are.
    global: { fetch: withFailureLog(withReadRetry((input, init) => fetch(input, init)), WEB_APP) },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options)
        } catch {
          // Server Components cannot set cookies. Safe to ignore: proxy.ts refreshes the
          // session on every request, and actions/route handlers can set cookies.
        }
      },
    },
  })
}

/** This app, for usage and failure signals (14.0e): the build id from next.config.ts. */
export const WEB_APP = { platform: "web", appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? "unknown" } as const

/** The signed-in user (verified with Supabase Auth), or null. */
export async function getUser() {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()
  return error ? null : data.user
}
