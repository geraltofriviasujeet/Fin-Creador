"use client"

import { useState, useTransition } from "react"
import { Star } from "lucide-react"
import { type WriteResult, charCount, toggleStar } from "@fin-creador/api"
import { FEEDBACK_KIND_OPTIONS, FEEDBACK_MAX_CHARS, type FeedbackKind, feedbackFormSchema, firstFieldErrors } from "@fin-creador/schemas"
import { cn } from "cn"
import { sendFeedbackAction } from "@/app/(app)/settings/actions"
import { Choice } from "@/components/loans/choice"
import { Button } from "@/components/ui/button"
import { FormMessage } from "@/components/ui/field"
import { controlClasses } from "@/components/ui/input"

// Settings → Send feedback (14.0d), same fields as the phone: what it is about, optional 1–5
// stars, a message, Send, then a short thank-you. The shared schema checks the form here and
// the shared writer checks it again on the server; the database caps it at 10 a day.

const NETWORK = "We couldn't reach the server. Your message is kept; try again."

export function FeedbackForm() {
  const [kind, setKind] = useState<FeedbackKind | "">("")
  const [rating, setRating] = useState("")
  const [message, setMessage] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setFormError(null)
    const values = { kind, rating, message }
    const checked = feedbackFormSchema.safeParse(values)
    if (!checked.success) {
      setErrors(firstFieldErrors(checked.error))
      return
    }
    setErrors({})
    start(async () => {
      let result: WriteResult
      try {
        result = await sendFeedbackAction(values)
      } catch {
        result = { status: "error", message: NETWORK }
      }
      if (result.status === "success") {
        setSent(result.message)
        setKind("")
        setRating("")
        setMessage("")
        return
      }
      // Everything typed stays in the form.
      setFormError(result.message)
      setErrors(result.fieldErrors ?? {})
    })
  }

  if (sent) {
    return (
      <div className="mt-5 grid gap-4">
        <FormMessage tone="success">{sent}</FormMessage>
        <div>
          <Button type="button" variant="secondary" onClick={() => setSent(null)}>
            Send more feedback
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
      {formError && <FormMessage tone="error">{formError}</FormMessage>}
      <Choice name="kind" legend="What is it about?" value={kind} options={FEEDBACK_KIND_OPTIONS} onChange={setKind} error={errors.kind} />
      <Stars value={rating} onChange={setRating} error={errors.rating} />
      <div className="grid gap-1.5">
        <label htmlFor="feedback-message" className="text-sm font-semibold text-ink">
          Your message
        </label>
        <textarea
          id="feedback-message"
          name="message"
          rows={4}
          maxLength={FEEDBACK_MAX_CHARS}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          aria-invalid={errors.message ? true : undefined}
          aria-describedby="feedback-message-hint"
          className={cn(controlClasses, "h-auto min-h-24 py-2")}
        />
        <p id="feedback-message-hint" className={cn("text-xs", errors.message ? "font-medium text-danger" : "text-muted-foreground")}>
          {errors.message ?? `${charCount(message, FEEDBACK_MAX_CHARS)}. Please leave out account numbers and passwords.`}
        </p>
      </div>
      <div>
        <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
          {pending ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  )
}

/** Optional 1–5 stars as a radio group; choosing the same star again clears it. */
function Stars({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const chosen = value === "" ? 0 : Number(value)
  return (
    <fieldset className="min-w-0" aria-describedby={error ? "feedback-rating-error" : undefined}>
      <legend className="mb-1.5 text-sm font-semibold text-ink">How do you like FinCreador? (optional)</legend>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            className="relative grid size-11 cursor-pointer place-items-center rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring md:size-9"
          >
            <input
              type="radio"
              name="rating"
              value={n}
              checked={chosen === n}
              onChange={() => onChange(toggleStar(value, n))}
              onClick={() => chosen === n && onChange(toggleStar(value, n))}
              aria-label={`${n} star${n === 1 ? "" : "s"}`}
              className="absolute inset-0 m-0 size-full cursor-pointer appearance-none opacity-0"
            />
            <Star aria-hidden="true" className={cn("size-6", n <= chosen ? "fill-brand-deep text-brand-deep" : "text-muted-foreground")} />
          </label>
        ))}
      </div>
      {error && (
        <p id="feedback-rating-error" className="mt-1.5 text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  )
}
