import type { UserClient } from "../income/client"

// In-app account deletion (14.2, migration 20261206120000_delete_my_account.sql), shared by web
// and mobile. The database deletes the caller's Auth user, and every table holding their data
// cascades from it; the confirmation word is checked there too. Callers sign out afterwards.

/** What the person types to confirm. */
export const DELETE_CONFIRM_WORD = "DELETE"

export const DELETE_ACCOUNT_WARNING =
  "This permanently deletes your FinCreador account and everything in it: accounts, entries, goals, budgets, loans, investments, Roma conversations and settings, on the web and on your phone. It can't be undone."

export type DeleteAccountResult = { ok: true } | { ok: false; message: string; field?: "confirm" }

/** True when the typed word confirms the deletion (surrounding spaces ignored, case must match). */
export function confirmsDeletion(typed: string): boolean {
  return typed.trim() === DELETE_CONFIRM_WORD
}

/** Deletes the signed-in person's account and all their data. */
export async function deleteMyAccount(supabase: UserClient, typed: string): Promise<DeleteAccountResult> {
  if (!confirmsDeletion(typed)) return { ok: false, message: `Type ${DELETE_CONFIRM_WORD} to confirm.`, field: "confirm" }
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { ok: false, message: "Your session has ended. Please sign in again." }
  const { error } = await supabase.rpc("delete_my_account", { p_confirm: DELETE_CONFIRM_WORD })
  if (error) {
    if (error.code === "FC079") return { ok: false, message: `Type ${DELETE_CONFIRM_WORD} to confirm.`, field: "confirm" }
    return { ok: false, message: "We couldn't delete your account. Check your connection and try again." }
  }
  return { ok: true }
}
