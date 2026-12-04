"use client"

import { useEffect } from "react"
import { appOpenStamp } from "@fin-creador/api"
import { noteAppOpenAction } from "@/lib/signals-actions"

// Notes once a day per browser and build that the web was loaded (14.0e). Remembers the day and
// build it was sent in localStorage (per user), so other page loads that day send nothing, but
// a new deploy the same day is sent (its version is recorded). Never shows anything.
export function AppOpen({ userId }: { userId: string }) {
  useEffect(() => {
    const key = `fc-app-open:${userId}`
    const today = appOpenStamp(process.env.NEXT_PUBLIC_APP_VERSION ?? "unknown")
    try {
      if (localStorage.getItem(key) === today) return
    } catch {
      // Storage blocked: the database still keeps it to once a day.
    }
    void noteAppOpenAction()
      .then((ok) => {
        if (ok) localStorage.setItem(key, today)
      })
      .catch(() => undefined)
  }, [userId])
  return null
}
