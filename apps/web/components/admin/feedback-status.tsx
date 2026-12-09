"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { setFeedbackStatusAction } from "@/app/admin/actions"
import { Button } from "@/components/ui/button"

const LABEL = { new: "Mark new", seen: "Mark seen", done: "Mark done" } as const

/** The status change buttons on one feedback message (the database checks the admin). */
export function FeedbackStatus({ id, status }: { id: string; status: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const options = (["seen", "done", "new"] as const).filter((s) => s !== status)

  function change(next: "new" | "seen" | "done") {
    setError(null)
    start(async () => {
      const result = await setFeedbackStatusAction(id, next).catch(() => ({ ok: false as const, message: "We couldn’t reach the server. Try again.", reauth: false }))
      if (!result.ok) {
        if (result.reauth) router.refresh()
        setError(result.message)
        return
      }
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {options.map((s) => (
        <Button key={s} type="button" variant="secondary" size="sm" disabled={pending} onClick={() => change(s)}>
          {LABEL[s]}
        </Button>
      ))}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
