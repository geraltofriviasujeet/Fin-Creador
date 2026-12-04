"use client"

import { useState, useTransition } from "react"
import { ThumbsDown, ThumbsUp } from "lucide-react"
import { type RateResult, charCount, romaThumbTap } from "@fin-creador/api"
import { ROMA_COMMENT_MAX_CHARS, ROMA_DOWN_REASON_OPTIONS, ROMA_SHARE_LABEL, ROMA_SHARE_NOTE, type RomaDownReason, type RomaRating, type RomaRatingInput } from "@fin-creador/schemas"
import { cn } from "cn"
import { rateRomaAnswerAction } from "@/app/(app)/roma/actions"
import { Choice } from "@/components/loans/choice"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, SHEET_ACTIONS } from "@/components/ui/dialog"
import { FormMessage } from "@/components/ui/field"
import { controlClasses } from "@/components/ui/input"
import { toast } from "@/components/ui/toast"

// 👍 / 👎 under a Roma answer (14.0d), as on the phone. A tap saves at once (romaThumbTap); 👎
// also opens a small dialog for a reason, a comment and "Share this answer with the builder"
// (off by default). Only shown for a stored turn (it has a message id).

const NETWORK = "We couldn't reach the server. Please try again."

async function send(input: RomaRatingInput): Promise<RateResult> {
  try {
    return await rateRomaAnswerAction(input)
  } catch {
    return { ok: false, message: NETWORK }
  }
}

export function RateAnswer({ messageId, initial }: { messageId: string; initial: RomaRating | null }) {
  const [rating, setRating] = useState<RomaRating | null>(initial)
  const [error, setError] = useState<string | null>(null)
  const [details, setDetails] = useState(false)
  const [pending, start] = useTransition()

  function tap(tapped: RomaRating) {
    const next = romaThumbTap(rating, tapped)
    if (next.openDetails) setDetails(true)
    if (!next.save) return
    const was = rating
    const save = next.save
    setRating(save)
    setError(null)
    start(async () => {
      const result = await send({ messageId, rating: save })
      if (!result.ok) {
        setRating(was)
        setError(result.message)
      }
    })
  }

  const thumb = (value: RomaRating, label: string, Icon: typeof ThumbsUp) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={rating === value}
      disabled={pending}
      onClick={() => tap(value)}
      className={cn(
        "grid size-11 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-canvas focus-visible:outline-2 focus-visible:outline-ring md:size-8",
        rating === value && "bg-canvas text-ink",
      )}
    >
      <Icon aria-hidden="true" className={cn("size-4", rating === value && "fill-brand")} />
    </button>
  )

  return (
    <div className="flex flex-wrap items-center gap-1">
      {thumb("up", "Good answer", ThumbsUp)}
      {thumb("down", "Not a good answer", ThumbsDown)}
      {rating && !error && <span className="text-xs text-muted-foreground">Thanks for rating.</span>}
      {error && <span className="text-xs font-medium text-danger" role="alert">{error}</span>}
      <Dialog open={details} onOpenChange={setDetails}>
        {details && (
          <DialogContent eyebrow="Roma" title="What went wrong?" description="Optional. It helps make Roma better.">
            <DownDetails messageId={messageId} onDone={() => setDetails(false)} onSaved={() => setRating("down")} />
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}

function DownDetails({ messageId, onDone, onSaved }: { messageId: string; onDone: () => void; onSaved: () => void }) {
  const [reason, setReason] = useState<RomaDownReason | "">("")
  const [comment, setComment] = useState("")
  const [share, setShare] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [commentError, setCommentError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setCommentError(null)
    start(async () => {
      const result = await send({ messageId, rating: "down", reason: reason || null, comment, share })
      if (result.ok) {
        onSaved()
        toast.success("Thanks. Your feedback was sent.")
        onDone()
        return
      }
      // Everything chosen and typed stays.
      if (result.field === "comment") setCommentError(result.message)
      else setError(result.message)
    })
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {error && <FormMessage tone="error">{error}</FormMessage>}
      <Choice name="reason" legend="Reason" value={reason} options={ROMA_DOWN_REASON_OPTIONS} onChange={setReason} grid />
      <div className="grid gap-1.5">
        <label htmlFor="roma-comment" className="text-sm font-semibold text-ink">
          Comment (optional)
        </label>
        <textarea
          id="roma-comment"
          rows={3}
          maxLength={ROMA_COMMENT_MAX_CHARS}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          aria-invalid={commentError ? true : undefined}
          aria-describedby="roma-comment-hint"
          className={cn(controlClasses, "h-auto min-h-20 py-2")}
        />
        <p id="roma-comment-hint" className={cn("text-xs", commentError ? "font-medium text-danger" : "text-muted-foreground")}>
          {commentError ?? charCount(comment, ROMA_COMMENT_MAX_CHARS)}
        </p>
      </div>
      <label className="flex min-h-[44px] cursor-pointer items-start gap-3 md:min-h-0">
        <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} aria-describedby="roma-share-note" className="mt-0.5 size-5 shrink-0 accent-brand-deep" />
        <span className="grid gap-0.5">
          <span className="text-sm font-semibold text-ink">{ROMA_SHARE_LABEL}</span>
          <span id="roma-share-note" className="text-xs text-muted-foreground">
            {ROMA_SHARE_NOTE}
          </span>
        </span>
      </label>
      <div className={`flex flex-wrap justify-end gap-2 ${SHEET_ACTIONS}`}>
        <Button type="button" variant="secondary" disabled={pending} onClick={onDone}>
          Skip
        </Button>
        <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
          {pending ? "Sending…" : "Send"}
        </Button>
      </div>
    </form>
  )
}
