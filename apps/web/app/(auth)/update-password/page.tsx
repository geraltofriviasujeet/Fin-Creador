import type { Metadata } from "next"
import { updatePasswordAction } from "@/app/(auth)/actions"
import { AuthCardPending } from "@/components/auth/signed-in-gate"
import { PerRequest } from "@/components/security/per-request"
import { AuthCard } from "@/components/auth/auth-card"
import { UpdatePasswordForm } from "@/components/auth/auth-forms"

export const metadata: Metadata = { title: "Choose a new password" }

export default function UpdatePasswordPage() {
  // At request time, so its scripts carry the CSP nonce (14.6, components/security/per-request.tsx).
  return (
    <PerRequest fallback={<AuthCardPending />}>
    <AuthCard title="Choose a new password" description="You’ll use it the next time you sign in.">
      <UpdatePasswordForm action={updatePasswordAction} />
    </AuthCard>
    </PerRequest>
  )
}
