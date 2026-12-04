"use client"

import { useEffect } from "react"
import { deviceDay } from "@fin-creador/api"
import { noteAppOpenAction } from "@/lib/signals-actions"

// Notes once a day per browser that the web was loaded (14.0e). Remembers the day it was sent
// in localStorage (per user), so other page loads that day send nothing. Never shows anything.
export function AppOpen({ userId }: { userId: string }) {
  useEffect(() => {
    const key = `fc-app-open:${userId}`
    const today = deviceDay()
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
