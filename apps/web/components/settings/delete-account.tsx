"use client"

import { useState, useTransition } from "react"
import { Trash2 } from "lucide-react"
import { DELETE_ACCOUNT_WARNING, DELETE_CONFIRM_WORD, confirmsDeletion } from "@fin-creador/api"
import { deleteAccountAction } from "@/app/(app)/settings/actions"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, SHEET_ACTIONS } from "@/components/ui/dialog"
import { FormMessage, TextField } from "@/components/ui/field"
import { clearSnapshotThen } from "@/lib/pwa/offline-sign-out"

// Settings → Account → Delete account (14.2). The person types DELETE; the database checks it
// again. On success the offline snapshot is deleted and the browser goes to sign-in with a full
// page load (like Sign out), so no page of the deleted account stays in the router cache.

export function DeleteAccount() {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | undefined>()
  const [pending, start] = useTransition()

  function change(next: boolean) {
    if (pending) return
    setOpen(next)
    if (!next) {
      setTyped("")
      setError(null)
      setFieldError(undefined)
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setFieldError(undefined)
    if (!confirmsDeletion(typed)) {
      setFieldError(`Type ${DELETE_CONFIRM_WORD} to confirm.`)
      return
    }
    start(async () => {
      const result = await deleteAccountAction(typed).catch(() => ({ ok: false as const, message: "We couldn’t reach the server. Try again." }))
      if (!result.ok) {
        if ("field" in result && result.field) setFieldError(result.message)
        else setError(result.message)
        return
      }
      await clearSnapshotThen(() => window.location.replace("/sign-in?notice=account-deleted"))
    })
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden="true" />
        Delete account
      </Button>
      <DialogContent eyebrow="Account" title="Delete your account?" description={DELETE_ACCOUNT_WARNING}>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          {error && <FormMessage tone="error">{error}</FormMessage>}
          <TextField
            name="confirm"
            label={`Type ${DELETE_CONFIRM_WORD} to confirm`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            error={fieldError}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={pending}
          />
          <div className={`flex flex-wrap justify-end gap-2 ${SHEET_ACTIONS}`}>
            <DialogClose render={<Button type="button" variant="secondary" disabled={pending} />}>Cancel</DialogClose>
            <Button type="submit" variant="destructive" size="lg" disabled={pending || !confirmsDeletion(typed)} aria-busy={pending}>
              {pending ? "Deleting…" : "Delete my account"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
