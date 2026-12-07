import type { UserClient } from "../income/client"

// Per-person rate limits counted in the database (14.6, migration 20261207120000_action_limits):
// take_action_slot records one attempt, or refuses when the last hour already holds the limit.

export type LimitedAction = "csv_export" | "delete_apple"

/** Attempts per person per rolling hour; the database holds the same numbers. */
export const ACTION_HOURLY_LIMITS: Record<LimitedAction, number> = { csv_export: 10, delete_apple: 5 }

/** "ok" (counted), "limited" (over the limit, not counted) or "error" (couldn't ask: refuse too). */
export async function takeActionSlot(supabase: Pick<UserClient, "rpc">, action: LimitedAction): Promise<"ok" | "limited" | "error"> {
  try {
    const { data, error } = await supabase.rpc("take_action_slot", { p_action: action })
    if (error) return "error"
    return data === true ? "ok" : "limited"
  } catch {
    return "error"
  }
}
