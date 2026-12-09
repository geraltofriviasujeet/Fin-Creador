import { reauthMethod } from "@fin-creador/api"
import { AdminReauth } from "@/components/admin/reauth"
import { createClient } from "@/lib/supabase/server"

/** The sign-in-again step, shown by the admin layout or by a page whose call came back FC088. */
export async function Reauth() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return <AdminReauth method={data.user ? reauthMethod(data.user) : "password"} />
}
