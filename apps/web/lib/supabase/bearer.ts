import { createClient } from "@supabase/supabase-js"
import type { Database } from "@fin-creador/api"
import { getPublicEnv } from "@/lib/env"

/**
 * Supabase client for a request that carries the user's own access token (the phone calling
 * POST /api/ai/chat, Sprint 13d). The publishable key plus that token, so every query runs as
 * that user under RLS; nothing is stored or refreshed. Route handlers only; the token is never
 * logged. Use createClient in ./server for cookie sessions.
 */
export function createBearerClient(accessToken: string) {
  const env = getPublicEnv()
  return createClient<Database>(env.supabaseUrl, env.supabasePublishableKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}
