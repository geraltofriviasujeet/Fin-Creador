import type { User } from "@supabase/supabase-js"
import type { UserClient } from "../income/client"

// In-app account deletion (14.2, migration 20261206120000_delete_my_account.sql), shared by web
// and mobile. The database deletes the caller's Auth user, and every table holding their data
// cascades from it. It checks the confirmation word again (FC079) and needs a sign-in within
// the last 15 minutes (FC080): the apps then sign the person in again (password, or Google) and
// retry. Callers sign out afterwards.
//
// Sign in with Apple accounts (14.3) are deleted only from the iPhone: the person signs in with
// Apple again and the phone sends that fresh authorization code to the web app's
// POST /api/account/delete-apple, which revokes the Apple tokens (Apple's /auth/revoke) before
// it calls delete_my_account, as Apple requires.

/** What the person types to confirm. */
export const DELETE_CONFIRM_WORD = "DELETE"

export const DELETE_ACCOUNT_WARNING =
  "This permanently deletes your FinCreador account and everything in it: accounts, entries, goals, budgets, loans, investments, Roma conversations and settings, on the web and on your phone. It can't be undone."

export const REAUTH_TO_DELETE = "Please sign in again to delete your account"

/** How the person proves it's them again before deleting. */
export type ReauthMethod = "password" | "google" | "apple"

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; message: string; field?: "confirm" | "password"; reauth?: true }

/** True when the typed word confirms the deletion (surrounding spaces ignored, case must match). */
export function confirmsDeletion(typed: string): boolean {
  return typed.trim() === DELETE_CONFIRM_WORD
}

/**
 * Apple whenever a Sign in with Apple login is linked (its tokens must be revoked, so that one
 * wins), else password when the account has an email-and-password login, otherwise Google.
 */
export function reauthMethod(user: Pick<User, "identities" | "app_metadata">): ReauthMethod {
  const providers = new Set<string>([
    ...(user.identities ?? []).map((i) => i.provider),
    ...((user.app_metadata?.providers as string[] | undefined) ?? []),
  ])
  if (providers.has("apple")) return "apple"
  return providers.has("email") ? "password" : "google"
}

/** The Apple user ID (the identity token's `sub`) of the account's Apple login, or null. */
export function appleSubject(user: Pick<User, "identities">): string | null {
  const identity = (user.identities ?? []).find((i) => i.provider === "apple")
  if (!identity) return null
  const sub = identity.identity_data?.sub
  return typeof sub === "string" && sub ? sub : identity.id || null
}

/** Shown on the web, where Apple accounts can't be deleted (no Sign in with Apple there). */
export const APPLE_DELETE_ON_PHONE =
  "This account uses Sign in with Apple. To delete it, open FinCreador on your iPhone and go to Settings → Account → Delete account."

/** Deletes the signed-in person's account and all their data. */
export async function deleteMyAccount(supabase: UserClient, typed: string): Promise<DeleteAccountResult> {
  if (!confirmsDeletion(typed)) return { ok: false, message: `Type ${DELETE_CONFIRM_WORD} to confirm.`, field: "confirm" }
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { ok: false, message: "Your session has ended. Please sign in again." }
  // Apple logins go through POST /api/account/delete-apple so their tokens are revoked first.
  if (appleSubject(auth.user)) return { ok: false, message: APPLE_DELETE_ON_PHONE }
  const { error } = await supabase.rpc("delete_my_account", { p_confirm: DELETE_CONFIRM_WORD })
  if (error) {
    if (error.code === "FC079") return { ok: false, message: `Type ${DELETE_CONFIRM_WORD} to confirm.`, field: "confirm" }
    if (error.code === "FC080") return { ok: false, message: `${REAUTH_TO_DELETE}.`, reauth: true }
    return { ok: false, message: "We couldn't delete your account. Check your connection and try again." }
  }
  return { ok: true }
}

/**
 * Signs the same person in again with their password, then deletes. The email is the signed-in
 * account's own, so this can never switch to someone else.
 */
export async function reauthWithPasswordAndDelete(supabase: UserClient, typed: string, password: string): Promise<DeleteAccountResult> {
  if (!confirmsDeletion(typed)) return { ok: false, message: `Type ${DELETE_CONFIRM_WORD} to confirm.`, field: "confirm" }
  if (!password) return { ok: false, message: "Enter your password.", field: "password" }
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user?.email) return { ok: false, message: "Your session has ended. Please sign in again." }
  const { data, error } = await supabase.auth.signInWithPassword({ email: auth.user.email, password })
  if (error || data.user?.id !== auth.user.id) {
    return { ok: false, message: error?.status === 429 ? "Too many tries. Please wait a few minutes and try again." : "That password isn't right.", field: "password" }
  }
  return deleteMyAccount(supabase, typed)
}

/** After a fresh Google sign-in: refuses if it signed in a different account than the one being deleted. */
export async function deleteAfterReauth(supabase: UserClient, typed: string, expectedUserId: string): Promise<DeleteAccountResult> {
  const { data: auth } = await supabase.auth.getUser()
  if (auth.user?.id !== expectedUserId) {
    return { ok: false, message: "That signed in a different account, so nothing was deleted. Check which account you're signed in to." }
  }
  return deleteMyAccount(supabase, typed)
}
