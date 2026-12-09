import "server-only"
import { notFound } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import type { AdminRange } from "./range"
import { engagementSchema, errorsSchema, feedbackSummarySchema, overviewSchema, romaEvalsSchema, romaQualitySchema, usersSchema } from "./schema"

// Server-side readers for /admin (15a). Each is one SECURITY DEFINER function that checks the
// caller in the database: FC087 (not an admin) becomes a 404 here, FC088 (this session signed in more
// than 60 minutes ago) asks the page to show the sign-in-again step. Runs as the signed-in user with the
// publishable key; there is no service-role key in the web app.

export const NOT_ADMIN = "FC087"
export const SIGN_IN_AGAIN = "FC088"

export type AdminResult<T> = { status: "ok"; data: T } | { status: "reauth" } | { status: "error" }

type Client = Awaited<ReturnType<typeof createClient>>
type RpcResponse = { data: unknown; error: { code?: string } | null }

async function adminCall<T>(run: (supabase: Client) => PromiseLike<RpcResponse>, parse: (data: unknown) => T | null): Promise<AdminResult<T>> {
  const supabase = await createClient()
  const { data, error } = await run(supabase)
  if (error) {
    if (error.code === NOT_ADMIN) notFound()
    if (error.code === SIGN_IN_AGAIN) return { status: "reauth" }
    return { status: "error" }
  }
  const parsed = parse(data)
  return parsed === null ? { status: "error" } : { status: "ok", data: parsed }
}

const zodParse =
  <T>(schema: { safeParse: (d: unknown) => { success: true; data: T } | { success: false } }) =>
  (data: unknown): T | null => {
    const r = schema.safeParse(data)
    return r.success ? r.data : null
  }

/** 'ok' or 'reauth'; a 404 for anyone else. */
export async function adminGate(): Promise<"ok" | "reauth" | "error"> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("admin_gate")
  if (error) {
    if (error.code === NOT_ADMIN) notFound()
    return "error"
  }
  return data === "reauth" ? "reauth" : "ok"
}

export const loadOverview = (days: AdminRange) => adminCall((s) => s.rpc("admin_overview", { p_days: days }), zodParse(overviewSchema))
export const loadUsers = (days: AdminRange) => adminCall((s) => s.rpc("admin_users", { p_days: days }), zodParse(usersSchema))
export const loadEngagement = (days: AdminRange) => adminCall((s) => s.rpc("admin_engagement", { p_days: days }), zodParse(engagementSchema))
export const loadFeedbackSummary = (days: AdminRange) =>
  adminCall((s) => s.rpc("admin_feedback_summary", { p_days: days }), zodParse(feedbackSummarySchema))
export const loadRomaQuality = (days: AdminRange) => adminCall((s) => s.rpc("admin_roma_quality", { p_days: days }), zodParse(romaQualitySchema))
export const loadRomaEvals = (days: AdminRange) => adminCall((s) => s.rpc("admin_roma_evals", { p_days: days }), zodParse(romaEvalsSchema))
export const loadErrors = (days: AdminRange) => adminCall((s) => s.rpc("admin_errors", { p_days: days }), zodParse(errorsSchema))

export const FEEDBACK_PAGE = 50

export type FeedbackRow = {
  id: string
  kind: string
  rating: number | null
  message: string
  platform: string
  app_version: string
  status: string
  created_at: string
  email: string | null
}

export const loadFeedback = (days: AdminRange, filters: { kind: string | null; status: string | null; before: string | null }) =>
  adminCall(
    (s) =>
      s.rpc("admin_feedback_list", {
        p_days: days,
        ...(filters.kind ? { p_kind: filters.kind } : {}),
        ...(filters.status ? { p_status: filters.status } : {}),
        ...(filters.before ? { p_before: filters.before } : {}),
        p_limit: FEEDBACK_PAGE,
      }),
    (data) => (Array.isArray(data) ? (data as FeedbackRow[]) : null)
  )

export type SharedAnswer = { id: string; question: string; answer: string; reason: string | null; comment: string | null; shared_at: string }

export const loadSharedAnswers = () =>
  adminCall((s) => s.rpc("admin_roma_shared", { p_limit: 50 }), (data) => (Array.isArray(data) ? (data as SharedAnswer[]) : null))
