"use client"

import { type FormEvent, startTransition, useEffect, useRef } from "react"

/**
 * onSubmit handler that runs a form action without React 19's automatic form reset.
 * With <form action={fn}>, React resets the form after the action; selects then snap to
 * their first option while their React state keeps the old value, so the screen and the
 * submitted data disagree after a validation error. Submitting this way keeps every
 * field exactly as the person left it. (React docs: useActionState / form reset.)
 *
 * One submit at a time: a second submit (a double click before the button shows as disabled)
 * is ignored until the action has finished (`pending` back to false), so a save, record or
 * void never runs twice.
 */
export function useSubmitWithoutReset(action: (formData: FormData) => void, pending: boolean) {
  const busy = useRef(false)
  useEffect(() => {
    if (!pending) busy.current = false
  }, [pending])
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy.current) return
    busy.current = true
    const formData = new FormData(event.currentTarget)
    startTransition(() => action(formData))
  }
}
