"use server"

import { noteWelcomeFinished, setWelcomeHidden } from "@fin-creador/api"
import { clearWelcome } from "@/lib/auth/welcome-cookie"
import { createClient } from "@/lib/supabase/server"

// The welcome (before Sprint 12a; the Get started card was removed 2026-11-21). Only the signed-in person's own row:
// RLS and the column grants enforce it, and the database stores its own time (migrations
// 20261120120000 and 20261120200000). This folder has no page; it only holds these actions.

async function signedIn() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return data.user ? { supabase, userId: data.user.id } : null
}

/**
 * The welcome closed (Skip, Escape, Start using FinCreador or Show me around). Clears this
 * sign-in's welcome cookie, so a reload doesn't bring it back; with "Don't show this again"
 * ticked, also hides it at later sign-ins on every device. Unticked never un-hides it.
 */
export async function closeWelcomeAction(hide: boolean): Promise<{ ok: boolean }> {
  await clearWelcome()
  if (hide !== true) return { ok: true }
  const s = await signedIn()
  if (!s) return { ok: false }
  return setWelcomeHidden(s.supabase, s.userId, true)
}

/** The last welcome slide was reached (15a-2c, the admin funnel); the database keeps the first time only. */
export async function noteWelcomeFinishedAction(): Promise<void> {
  const s = await signedIn()
  if (s) await noteWelcomeFinished(s.supabase)
}

/**
 * Settings → "Show the welcome when I sign in". Takes effect from the next sign-in: this
 * sign-in's cookie (still there when the welcome was off at sign-in) is cleared, so turning it
 * on doesn't open the welcome on the next page load.
 */
export async function setWelcomeOnSignInAction(show: boolean): Promise<{ ok: boolean }> {
  if (typeof show !== "boolean") return { ok: false }
  const s = await signedIn()
  if (!s) return { ok: false }
  const result = await setWelcomeHidden(s.supabase, s.userId, !show)
  if (result.ok) await clearWelcome()
  return result
}
