"use client"

import { useActionState, useEffect, useState, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Trash2 } from "lucide-react"
import { APPLE_DELETE_ON_PHONE, DELETE_ACCOUNT_WARNING, DELETE_CONFIRM_WORD, type DeleteAccountResult, type ReauthMethod, confirmsDeletion } from "@fin-creador/api"
import { signInWithGoogleAction } from "@/app/(auth)/actions"
import { deleteAccountAction, reauthAndDeleteAccountAction } from "@/app/(app)/settings/actions"
import { GoogleIcon } from "@/components/auth/auth-forms"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, SHEET_ACTIONS } from "@/components/ui/dialog"
import { FormMessage, TextField } from "@/components/ui/field"
import { initialFormState } from "@/lib/form-state"
import { clearSnapshotThen } from "@/lib/pwa/offline-sign-out"

// Settings → Account → Delete account (14.2). The person types DELETE; the database checks it
// again and needs a sign-in in the last 15 minutes (FC080). Then email accounts re-enter their
// password here; Google accounts sign in with Google again and come back to this dialog
// (/settings?delete-account=1) to confirm. On success the offline snapshot is deleted and the
// browser goes to sign-in with a full page load (like Sign out). Sign in with Apple accounts
// (14.3) are deleted only from the iPhone, where the Apple tokens are revoked first.

const REOPEN = "delete-account"
const NETWORK: DeleteAccountResult = { ok: false, message: "We couldn’t reach the server. Try again." }

export function DeleteAccount({ email, reauth }: { email: string; reauth: ReauthMethod }) {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  // Back from the fresh Google sign-in (?delete-account=1): the dialog opens again.
  const [open, setOpen] = useState(() => params.get(REOPEN) === "1")
  const [typed, setTyped] = useState("")
  const [password, setPassword] = useState("")
  const [needsReauth, setNeedsReauth] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{ confirm?: string; password?: string }>({})
  const [pending, start] = useTransition()
  const [googleState, googleAction, googlePending] = useActionState(signInWithGoogleAction, initialFormState)

  // Drop the param so a refresh doesn't open the dialog again.
  useEffect(() => {
    if (params.get(REOPEN) !== "1") return
    const rest = new URLSearchParams(params)
    rest.delete(REOPEN)
    router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false })
  }, [params, pathname, router])

  function change(next: boolean) {
    if (pending) return
    setOpen(next)
    if (!next) {
      setTyped("")
      setPassword("")
      setNeedsReauth(false)
      setError(null)
      setFieldErrors({})
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setFieldErrors({})
    if (!confirmsDeletion(typed)) {
      setFieldErrors({ confirm: `Type ${DELETE_CONFIRM_WORD} to confirm.` })
      return
    }
    start(async () => {
      const call = needsReauth && reauth === "password" ? reauthAndDeleteAccountAction(typed, password) : deleteAccountAction(typed)
      const result = await call.catch(() => NETWORK)
      if (!result.ok) {
        if (result.reauth) setNeedsReauth(true)
        if (result.field) setFieldErrors({ [result.field]: result.message })
        else setError(result.message)
        return
      }
      await clearSnapshotThen(() => window.location.replace("/sign-in?notice=account-deleted"))
    })
  }

  const googleStep = needsReauth && reauth === "google"

  return (
    <Dialog open={open} onOpenChange={change}>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden="true" />
        Delete account
      </Button>
      <DialogContent eyebrow="Account" title="Delete your account?" description={`${DELETE_ACCOUNT_WARNING} Signed in as ${email}.`}>
        {reauth === "apple" ? (
          <div className="grid gap-4">
            <FormMessage tone="info">{APPLE_DELETE_ON_PHONE}</FormMessage>
            <div className={`flex flex-wrap justify-end gap-2 ${SHEET_ACTIONS}`}>
              <DialogClose render={<Button type="button" variant="secondary" />}>Close</DialogClose>
            </div>
          </div>
        ) : googleStep ? (
          <form action={googleAction} className="grid gap-4">
            <FormMessage tone="info">To keep your account safe, sign in with Google again. You’ll come back here to confirm.</FormMessage>
            {googleState.status === "error" && googleState.message && <FormMessage tone="error">{googleState.message}</FormMessage>}
            <input type="hidden" name="next" value={`/settings?${REOPEN}=1`} />
            <div className={`flex flex-wrap justify-end gap-2 ${SHEET_ACTIONS}`}>
              <DialogClose render={<Button type="button" variant="secondary" />}>Cancel</DialogClose>
              <Button type="submit" variant="secondary" size="lg" disabled={googlePending} aria-busy={googlePending}>
                <GoogleIcon />
                {googlePending ? "Redirecting to Google…" : "Sign in with Google again"}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={submit} className="grid gap-4" noValidate>
            {error && <FormMessage tone={needsReauth ? "info" : "error"}>{error}</FormMessage>}
            <TextField
              name="confirm"
              label={`Type ${DELETE_CONFIRM_WORD} to confirm`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              error={fieldErrors.confirm}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              disabled={pending}
            />
            {needsReauth && (
              <TextField
                name="password"
                type="password"
                label="Your password"
                hint="To keep your account safe, enter your password again."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fieldErrors.password}
                autoComplete="current-password"
                disabled={pending}
              />
            )}
            <div className={`flex flex-wrap justify-end gap-2 ${SHEET_ACTIONS}`}>
              <DialogClose render={<Button type="button" variant="secondary" disabled={pending} />}>Cancel</DialogClose>
              <Button
                type="submit"
                variant="destructive"
                size="lg"
                disabled={pending || !confirmsDeletion(typed) || (needsReauth && !password)}
                aria-busy={pending}
              >
                {pending ? "Deleting…" : "Delete my account"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
