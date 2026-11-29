import type { NextRequest } from "next/server"
import type { UserClient } from "@fin-creador/api"
import { type ChatAuth, authenticateChat } from "@/lib/ai/chat-auth"
import { getPublicEnv } from "@/lib/env"
import { createBearerClient } from "@/lib/supabase/bearer"
import { createClient } from "@/lib/supabase/server"

/**
 * Who is calling a Roma route (13d): the web's session cookie or the phone's Authorization:
 * Bearer token, under the rules in chat-auth.ts. POST /api/ai/chat and GET /api/ai/status use
 * this one function, so the two can't drift apart. Route handlers only.
 */
export function authenticateRomaRequest(request: NextRequest): Promise<ChatAuth<UserClient>> {
  return authenticateChat<UserClient>(request.headers, request.nextUrl.origin, {
    publishableKey: getPublicEnv().supabasePublishableKey,
    async verifyBearer(token) {
      const client = createBearerClient(token)
      const { data, error } = await client.auth.getUser(token)
      return error || !data.user ? null : { client, user: data.user }
    },
    async cookieSession() {
      const client = await createClient()
      const { data } = await client.auth.getUser()
      return { client, user: data.user }
    },
  })
}
