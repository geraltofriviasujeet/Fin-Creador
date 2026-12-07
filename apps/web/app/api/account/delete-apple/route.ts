import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { DELETE_CONFIRM_WORD, appleSubject, confirmsDeletion, takeActionSlot } from "@fin-creador/api"
import { authenticateRomaRequest } from "@/lib/ai/route-auth"
import { readAppleConfig, revokeAppleTokens } from "@/lib/account/apple-revoke"

// Deleting a Sign in with Apple account (14.3), called only by the iPhone app right after the
// person signed in with Apple again: `Authorization: Bearer <access token>` and
// { confirm: "DELETE", authorizationCode }. The Apple tokens are revoked first (Apple's
// requirement, lib/account/apple-revoke.ts); only then is delete_my_account called as that
// user, under the same rules as 14.2 (FC079, FC080). If the revoke fails nothing is deleted.
// Bearer only (the web has no Sign in with Apple); the shared bearer rules are in
// lib/ai/chat-auth.ts. Nothing about the code, the tokens or the person is logged. At most 5
// attempts per person per hour (take_action_slot, 14.6).

const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }

const bodySchema = z.object({
  confirm: z.string().max(20),
  authorizationCode: z.string().min(1).max(2000).regex(/^[A-Za-z0-9._-]+$/),
})

export type DeleteAppleCode =
  | "signed_out"
  | "bad_request"
  | "confirm"
  | "not_apple"
  | "unavailable"
  | "invalid_code"
  | "wrong_account"
  | "apple_unavailable"
  | "reauth"
  | "rate_limited"
  | "server"

const MESSAGES: Record<DeleteAppleCode, string> = {
  signed_out: "Your session has ended. Please sign in again.",
  bad_request: "Something went wrong. Please try again.",
  confirm: `Type ${DELETE_CONFIRM_WORD} to confirm.`,
  not_apple: "This account doesn’t use Sign in with Apple.",
  unavailable: "Deleting accounts that use Sign in with Apple isn’t available right now. Nothing was deleted. Please try again later.",
  invalid_code: "Sign in with Apple didn’t finish. Nothing was deleted. Please try again.",
  wrong_account: "That was a different Apple ID, so nothing was deleted. Sign in with the Apple ID you use for FinCreador.",
  apple_unavailable: "We couldn’t reach Apple, so nothing was deleted. Check your connection and try again.",
  reauth: "Please sign in again to delete your account.",
  rate_limited: "Too many tries in the last hour, so nothing was deleted. Please try again a little later.",
  server: "We couldn’t delete your account. Check your connection and try again.",
}

const STATUS: Record<DeleteAppleCode, number> = {
  signed_out: 401,
  bad_request: 400,
  confirm: 400,
  not_apple: 400,
  unavailable: 503,
  invalid_code: 400,
  wrong_account: 403,
  apple_unavailable: 502,
  reauth: 403,
  rate_limited: 429,
  server: 500,
}

const fail = (code: DeleteAppleCode) => NextResponse.json({ status: "error", code, message: MESSAGES[code] }, { status: STATUS[code], headers: NO_STORE })

export async function POST(request: NextRequest) {
  const who = await authenticateRomaRequest(request)
  if (who.outcome !== "bearer") return fail("signed_out")

  const parsed = bodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return fail("bad_request")
  if (!confirmsDeletion(parsed.data.confirm)) return fail("confirm")

  const { data: auth, error: authError } = await who.client.auth.getUser(who.accessToken)
  if (authError || !auth.user || auth.user.id !== who.user.id) return fail("signed_out")
  const subject = appleSubject(auth.user)
  if (!subject) return fail("not_apple")

  const config = readAppleConfig(process.env)
  if (!config) return fail("unavailable")

  // At most 5 attempts per person per hour reach Apple (14.6; counted in the database).
  const slot = await takeActionSlot(who.client, "delete_apple")
  if (slot !== "ok") return fail(slot === "limited" ? "rate_limited" : "server")

  const revoked = await revokeAppleTokens({ config, fetch }, parsed.data.authorizationCode, subject)
  if (!revoked.ok) return fail(revoked.reason)

  const { error } = await who.client.rpc("delete_my_account", { p_confirm: DELETE_CONFIRM_WORD })
  if (error) return fail(error.code === "FC080" ? "reauth" : error.code === "FC079" ? "confirm" : "server")
  return NextResponse.json({ status: "ok" }, { headers: NO_STORE })
}
