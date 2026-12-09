import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "../database.types"

/**
 * The signed-in user's Supabase client (publishable key + their session). Every query and
 * write below runs under RLS as that user; there is no service-role path.
 */
export type UserClient = SupabaseClient<Database>

export type TodayOk = { ok: true; userId: string; today: string }
export type Today = TodayOk | { ok: false; reason: "unauthenticated" | "unavailable" }

// Clients whose session lives on this device (the phone, the browser). Their reads take the
// user id from the stored session instead of asking the auth server every time; access is still
// enforced on the server by RLS against the verified token. Server clients keep getUser().
const localSessions = new WeakSet<object>()

/** Marks a phone or browser client: userToday() reads its session locally (getSession). */
export function readSessionLocally(supabase: UserClient): void {
  localSessions.add(supabase.auth)
}

async function signedInUserId(supabase: UserClient): Promise<string | null> {
  if (localSessions.has(supabase.auth)) {
    const { data } = await supabase.auth.getSession()
    return data.session?.user.id ?? null
  }
  const { data } = await supabase.auth.getUser()
  return data.user?.id ?? null
}

/**
 * The user's local date from the database (the same function its "no future dates" rules
 * use). Never falls back to the device clock: if this fails, callers must not save. A read
 * (GET), so a gateway timeout may be retried. Screens that load several parts read it once and
 * pass it on (loaders take an optional `day`).
 */
export async function userToday(supabase: UserClient): Promise<Today> {
  const userId = await signedInUserId(supabase)
  if (!userId) return { ok: false, reason: "unauthenticated" }
  const { data, error } = await supabase.rpc("user_local_today", { p_user_id: userId }, { get: true })
  if (error || typeof data !== "string") return { ok: false, reason: "unavailable" }
  return { ok: true, userId, today: data }
}

export const TODAY_UNAVAILABLE = "We couldn't check today's date. Check your connection and try again."
