"use server"

import { revalidatePath } from "next/cache"
import { NOT_ADMIN, SIGN_IN_AGAIN } from "@/lib/admin/data"
import { FEEDBACK_STATUSES, pickFilter } from "@/lib/admin/schema"
import { isAdminPath } from "@/lib/auth/routes"
import { type FormState, readFields } from "@/lib/form-state"
import { createClient } from "@/lib/supabase/server"

// Admin actions (15a). The database decides who may do what: every call below runs as the
// signed-in user and the admin functions check the admins table and the 15-minute sign-in.

export type StatusResult = { ok: true } | { ok: false; message: string; reauth?: boolean }

/** Feedback inbox: mark one message new / seen / done. */
export async function setFeedbackStatusAction(id: string, status: string): Promise<StatusResult> {
  const next = pickFilter(status, FEEDBACK_STATUSES)
  if (!next || typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, message: "That change isn’t valid." }
  const supabase = await createClient()
  const { error } = await supabase.rpc("admin_set_feedback_status", { p_id: id, p_status: next })
  if (error) {
    if (error.code === SIGN_IN_AGAIN) return { ok: false, message: "Please sign in again.", reauth: true }
    if (error.code === NOT_ADMIN) return { ok: false, message: "That isn’t available." }
    return { ok: false, message: "We couldn’t change it. Try again." }
  }
  revalidatePath("/admin/feedback")
  return { ok: true }
}

/**
 * The sign-in-again step for email accounts: the same person's password, then back to the admin
 * page they were on. The email is the signed-in account's own, so this can't switch accounts.
 */
export async function adminReauthAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { password, next } = readFields(formData, ["password", "next"])
  const to = next && isAdminPath(next) ? next : "/admin"
  if (!password) return { status: "error", fieldErrors: { password: "Enter your password." } }
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user?.email) return { status: "error", message: "Your session has ended. Please sign in again." }
  const { data, error } = await supabase.auth.signInWithPassword({ email: auth.user.email, password })
  if (error || data.user?.id !== auth.user.id) {
    return {
      status: "error",
      fieldErrors: { password: error?.status === 429 ? "Too many tries. Please wait a few minutes and try again." : "That password isn’t right." },
    }
  }
  return { status: "success", redirectTo: to }
}
