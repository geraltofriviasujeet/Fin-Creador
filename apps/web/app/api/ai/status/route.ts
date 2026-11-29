import { type NextRequest, NextResponse } from "next/server"
import { loadRomaLookupsLeft } from "@fin-creador/api"
import { CHAT_MESSAGES } from "@/lib/ai/handle"
import { readLlmConfig, readSearchConfig } from "@/lib/ai/config"
import { authenticateRomaRequest } from "@/lib/ai/route-auth"
import { romaStatus } from "@/lib/ai/status"

// Roma's status for the phone (Sprint 13d PR 3): the person's opt-in, the server's switch and
// web lookups left (lib/ai/status.ts). Same callers as POST /api/ai/chat (lib/ai/route-auth.ts):
// the phone's bearer token, or the web's cookie from its own origin. Reads only, under RLS;
// nothing is reserved or spent. The web reads these on the server and doesn't call it.

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }

export async function GET(request: NextRequest) {
  const who = await authenticateRomaRequest(request)
  if (who.outcome === "forbidden") {
    return NextResponse.json({ status: "error", code: "forbidden", message: "Not allowed." }, { status: 403, headers: NO_STORE })
  }
  if (who.outcome === "unauthorized" || !who.user) {
    return NextResponse.json({ status: "error", code: "signed_out", message: CHAT_MESSAGES.signed_out }, { status: 401, headers: NO_STORE })
  }
  const supabase = who.client
  const userId = who.user.id
  const searchOn = readSearchConfig(process.env).status === "on"
  const body = await romaStatus({
    llmOn: readLlmConfig(process.env).status === "on",
    searchOn,
    async loadEnabled() {
      const { data, error } = await supabase.from("profiles").select("roma_enabled").eq("id", userId).maybeSingle()
      return error || !data ? null : data.roma_enabled
    },
    loadLookups: (on) => loadRomaLookupsLeft(supabase, on),
  })
  if (!body) {
    return NextResponse.json({ status: "error", code: "unavailable", message: "Roma's status couldn't be read. Try again." }, { status: 500, headers: NO_STORE })
  }
  return NextResponse.json(body, { status: 200, headers: NO_STORE })
}
