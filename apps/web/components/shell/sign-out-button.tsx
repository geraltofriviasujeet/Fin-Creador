"use client"

import { useState } from "react"
import { LogOut } from "lucide-react"
import { SIGN_OUT_CONFIRM } from "@fin-creador/api"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, SHEET_ACTIONS } from "@/components/ui/dialog"

/**
 * Sign out with a confirm (14.4). The trigger only opens the dialog; Cancel (or Escape, or the
 * close button) just closes it: no post, no reload. The dialog's Sign out is the plain post to
 * /auth/sign-out (a full page load, see app/auth/sign-out/route.ts), so the offline guard
 * (components/pwa/sign-out-guard.tsx) still handles it. Every button works offline.
 */
export function SignOutButton({ look }: { look: "sidebar" | "button" }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {look === "sidebar" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Sign out"
          title="Sign out"
          className="flex size-10 shrink-0 items-center justify-center rounded-lg text-nav-muted hover:bg-white/5 hover:text-nav-text"
        >
          <LogOut aria-hidden="true" className="size-5" />
        </button>
      ) : (
        <Button type="button" variant="secondary" availableOffline onClick={() => setOpen(true)}>
          <LogOut aria-hidden="true" />
          Sign out
        </Button>
      )}
      <DialogContent title={SIGN_OUT_CONFIRM.title} className="max-w-md">
        <form method="post" action="/auth/sign-out" className={`flex flex-wrap justify-end gap-2 ${SHEET_ACTIONS}`}>
          <DialogClose render={<Button type="button" variant="secondary" availableOffline />}>{SIGN_OUT_CONFIRM.cancel}</DialogClose>
          <Button type="submit" size="lg" availableOffline>
            {SIGN_OUT_CONFIRM.confirm}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
