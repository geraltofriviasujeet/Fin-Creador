"use client"

import { useActionState, useEffect } from "react"
import { usePathname } from "next/navigation"
import type { ReauthMethod } from "@fin-creador/api"
import { signInWithGoogleAction } from "@/app/(auth)/actions"
import { adminReauthAction } from "@/app/admin/actions"
import { GoogleIcon } from "@/components/auth/auth-forms"
import { SignOutButton } from "@/components/shell/sign-out-button"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardTitle } from "@/components/ui/card"
import { FormMessage, TextField } from "@/components/ui/field"
import { initialFormState } from "@/lib/form-state"

// The admin area needs this session to have signed in within the last 60 minutes (FC088; the
// session's own sign-in time, so a sign-in on another device doesn't count).
// Email accounts re-enter their password here; Google accounts sign in with Google again and
// come back to the same admin page; Apple accounts sign out and back in.

export function AdminReauth({ method }: { method: ReauthMethod }) {
  const next = usePathname()
  const [state, action, pending] = useActionState(adminReauthAction, initialFormState)
  const [googleState, googleAction, googlePending] = useActionState(signInWithGoogleAction, initialFormState)

  // A full page load, so the admin pages are fetched fresh with the new sign-in.
  useEffect(() => {
    if (state.status === "success" && state.redirectTo) window.location.assign(state.redirectTo)
  }, [state])

  return (
    <Card className="mx-auto grid max-w-md gap-4" aria-labelledby="reauth-title">
      <div className="grid gap-1">
        <CardTitle id="reauth-title">Sign in again</CardTitle>
        <CardDescription>For the admin area you need to have signed in within the last hour on this device.</CardDescription>
      </div>
      {method === "password" && (
        <form action={action} className="grid gap-4" noValidate>
          {state.status === "error" && state.message && <FormMessage tone="error">{state.message}</FormMessage>}
          <input type="hidden" name="next" value={next} />
          <TextField
            name="password"
            type="password"
            label="Your password"
            autoComplete="current-password"
            error={state.fieldErrors?.password}
            disabled={pending}
            autoFocus
          />
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending ? "Signing in…" : "Continue"}
          </Button>
        </form>
      )}
      {method === "google" && (
        <form action={googleAction} className="grid gap-4">
          {googleState.status === "error" && googleState.message && <FormMessage tone="error">{googleState.message}</FormMessage>}
          <input type="hidden" name="next" value={next} />
          <Button type="submit" variant="secondary" disabled={googlePending} aria-busy={googlePending}>
            <GoogleIcon />
            {googlePending ? "Redirecting to Google…" : "Sign in with Google again"}
          </Button>
        </form>
      )}
      {method === "apple" && (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">Sign out, sign in again with Apple, then open this page again.</p>
          <SignOutButton look="button" />
        </div>
      )}
    </Card>
  )
}
