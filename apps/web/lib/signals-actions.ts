"use server"

import { noteAppOpen } from "@fin-creador/api"
import { WEB_APP, createClient } from "@/lib/supabase/server"

// The web was loaded today (14.0e, app_activity_days): platform and build id only. The database
// keeps one row per person per platform per day; a new build that day updates its version.
export async function noteAppOpenAction(): Promise<boolean> {
  return noteAppOpen(await createClient(), WEB_APP)
}
