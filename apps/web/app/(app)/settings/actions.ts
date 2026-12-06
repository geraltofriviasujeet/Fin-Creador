"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import {
  type DeleteAccountResult,
  INVALID_TIME_ZONE_CODE,
  deleteMyAccount,
  reauthWithPasswordAndDelete,
  type WriteResult,
  profileUpdateColumns,
  saveExpenseCategory,
  sendFeedback,
  setExpenseCategoryArchived,
} from "@fin-creador/api"
import { profileUpdateSchema } from "@fin-creador/schemas"
import { clearWelcome } from "@/lib/auth/welcome-cookie"
import { type FormState, readFields, validate } from "@/lib/form-state"
import { createClient } from "@/lib/supabase/server"

const FIELDS = ["displayName", "phone", "country", "currency", "timeZone"] as const

export async function updateProfileAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = readFields(formData, FIELDS)
  const result = validate(profileUpdateSchema, input, FIELDS)
  if (!result.ok) return result.state

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) redirect("/sign-in?next=%2Fsettings")

  // Only the columns the migration grants UPDATE on; RLS restricts the row to the caller.
  const { data, error } = await supabase
    .from("profiles")
    .update(profileUpdateColumns(result.data))
    .eq("id", auth.user.id)
    .select("id")
    .maybeSingle()

  if (error?.code === INVALID_TIME_ZONE_CODE) {
    return { status: "error", message: "Please fix the highlighted fields.", fieldErrors: { timeZone: "Unknown time zone" }, values: input }
  }
  if (error || !data) {
    return { status: "error", message: "We couldn’t save your profile. Please try again.", values: input }
  }

  revalidatePath("/", "layout") // the sidebar shows the display name
  return { status: "success", message: "Profile saved.", values: input }
}

// Expense categories: thin wrappers around the shared writers in packages/api (RLS applies).

async function signedInClient() {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) redirect("/sign-in?next=%2Fsettings")
  return supabase
}

function categoryState(result: WriteResult, values?: Record<string, string>): FormState {
  if (result.status === "success") {
    revalidatePath("/settings")
    revalidatePath("/transactions")
    return { status: "success", message: result.message }
  }
  return { status: "error", message: result.message, fieldErrors: result.fieldErrors, values }
}

export async function saveExpenseCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = readFields(formData, ["id", "name", "icon"])
  return categoryState(await saveExpenseCategory(await signedInClient(), input), input)
}

export async function setExpenseCategoryArchivedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id = "", archived } = readFields(formData, ["id", "archived"])
  return categoryState(await setExpenseCategoryArchived(await signedInClient(), { id, archived: archived === "true" }))
}

// Roma opt-in (Sprint 10.1). Only roma_enabled is written; turning Roma off also clears the
// descriptions consent (the profiles_roma_consent trigger). RLS limits the row to the caller.
export async function setRomaEnabledAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const enabled = formData.get("enabled") === "true"
  const supabase = await signedInClient()
  const { data: auth } = await supabase.auth.getUser()
  const { data, error } = await supabase
    .from("profiles")
    .update({ roma_enabled: enabled })
    .eq("id", auth.user?.id ?? "")
    .select("id")
    .maybeSingle()
  if (error || !data) return { status: "error", message: "We couldn’t change this setting. Please try again." }
  revalidatePath("/settings")
  revalidatePath("/roma")
  return { status: "success", message: enabled ? "Roma is on." : "Roma is off." }
}

// Transaction descriptions (Sprint 10.2), apart from Roma on/off. Allowing sends any value
// (the profiles_roma_consent trigger stores the server's now(), and refuses while Roma is
// off); withdrawing sets null and leaves Roma on. RLS limits the row to the caller.
export async function setRomaDescriptionsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const allowed = formData.get("allowed") === "true"
  const supabase = await signedInClient()
  const { data: auth } = await supabase.auth.getUser()
  const { data, error } = await supabase
    .from("profiles")
    .update({ roma_descriptions_ok_at: allowed ? new Date().toISOString() : null })
    .eq("id", auth.user?.id ?? "")
    .select("roma_descriptions_ok_at")
    .maybeSingle()
  if (error || !data || (data.roma_descriptions_ok_at !== null) !== allowed) {
    return { status: "error", message: "We couldn’t change this setting. Please try again." }
  }
  revalidatePath("/settings")
  return { status: "success", message: allowed ? "Roma may send descriptions." : "Roma won’t send descriptions." }
}

// Settings → Send feedback (14.0d): the shared writer, as the signed-in user (RLS; the database
// caps it at 10 a day). The version is this build's id (next.config.ts).
export async function sendFeedbackAction(input: Record<string, string>): Promise<WriteResult> {
  return sendFeedback(await createClient(), input, { platform: "web", appVersion: process.env.NEXT_PUBLIC_APP_VERSION ?? "unknown" })
}

/**
 * Deletes the signed-in person's account and all their data (14.2), then ends this browser's
 * session and clears the welcome cookie. The page clears the offline snapshot and goes to
 * sign-in itself (a full page load, like Sign out). Without a sign-in in the last 15 minutes
 * the result asks for one (`reauth`).
 */
export async function deleteAccountAction(confirm: string): Promise<DeleteAccountResult> {
  const supabase = await createClient()
  return afterDelete(supabase, await deleteMyAccount(supabase, confirm))
}

/** The same, after the person re-enters their password (email accounts). */
export async function reauthAndDeleteAccountAction(confirm: string, password: string): Promise<DeleteAccountResult> {
  const supabase = await createClient()
  return afterDelete(supabase, await reauthWithPasswordAndDelete(supabase, confirm, password))
}

async function afterDelete(supabase: Awaited<ReturnType<typeof createClient>>, result: DeleteAccountResult): Promise<DeleteAccountResult> {
  if (!result.ok) return result
  // The Auth user is gone, so every session already ended; this clears this browser's cookies.
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined)
  await clearWelcome()
  return result
}
