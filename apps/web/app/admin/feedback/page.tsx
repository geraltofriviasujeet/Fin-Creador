import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"
import { FeedbackStatus } from "@/components/admin/feedback-status"
import { LoadError, Section, Skeleton, when } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SelectField } from "@/components/ui/field"
import { FEEDBACK_PAGE, loadFeedback } from "@/lib/admin/data"
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, pickBefore, pickFilter } from "@/lib/admin/schema"

export const metadata: Metadata = { title: "Feedback" }

const KIND: Record<string, string> = { bug: "Bug", idea: "Idea", praise: "Praise", other: "Other" }
const STATUS: Record<string, string> = { new: "New", seen: "Seen", done: "Done" }
const PLATFORM: Record<string, string> = { web: "Web", android: "Android", ios: "iOS" }

export default function AdminFeedbackPage({ searchParams }: PageProps<"/admin/feedback">) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-(--fc-tracking-heading)">Feedback</h1>
      <Suspense fallback={<Skeleton />}>
        <Inbox searchParams={searchParams} />
      </Suspense>
    </>
  )
}

async function Inbox({ searchParams }: { searchParams: PageProps<"/admin/feedback">["searchParams"] }) {
  const params = await searchParams
  const kind = pickFilter(params.kind, FEEDBACK_KINDS)
  const status = pickFilter(params.status, FEEDBACK_STATUSES)
  const before = pickBefore(params.before)
  const result = await loadFeedback({ kind, status, before })
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="feedback" />
  const rows = result.data
  const last = rows[rows.length - 1]
  const older = rows.length === FEEDBACK_PAGE && last ? `?${new URLSearchParams({ ...(kind ? { kind } : {}), ...(status ? { status } : {}), before: last.created_at })}` : null

  return (
    <Section id="inbox" title="Inbox" description="What people sent from Settings → Send feedback, newest first.">
      <form method="get" className="flex flex-wrap items-end gap-3">
        <SelectField name="kind" label="Kind" defaultValue={kind ?? ""} className="w-36">
          <option value="">All kinds</option>
          {FEEDBACK_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND[k]}
            </option>
          ))}
        </SelectField>
        <SelectField name="status" label="Status" defaultValue={status ?? ""} className="w-36">
          <option value="">All statuses</option>
          {FEEDBACK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS[s]}
            </option>
          ))}
        </SelectField>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
      </form>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{kind || status || before ? "No feedback matches." : "No feedback yet."}</p>
      ) : (
        <ul aria-label="Feedback messages" className="grid gap-3">
          {rows.map((f) => (
            <li key={f.id} data-feedback={f.id} className="grid gap-2 rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge tone={f.kind === "bug" ? "negative" : f.kind === "praise" ? "positive" : "info"}>{KIND[f.kind] ?? f.kind}</Badge>
                <Badge tone={f.status === "new" ? "savings" : "neutral"}>{STATUS[f.status] ?? f.status}</Badge>
                {f.rating !== null && <span aria-label={`${f.rating} of 5 stars`}>{"★".repeat(f.rating)}{"☆".repeat(5 - f.rating)}</span>}
                <span>
                  {PLATFORM[f.platform] ?? f.platform} · {f.app_version}
                </span>
                <span>{when(f.created_at)}</span>
              </div>
              <p className="text-sm whitespace-pre-wrap">{f.message}</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {f.email ? (
                  <a
                    href={`mailto:${f.email}?subject=${encodeURIComponent("Your FinCreador feedback")}`}
                    className="text-sm text-ink underline underline-offset-4 hover:no-underline"
                  >
                    Reply by email <span className="text-muted-foreground">({f.email})</span>
                  </a>
                ) : (
                  <span className="text-sm text-muted-foreground">No email</span>
                )}
                <FeedbackStatus id={f.id} status={f.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {(older || before) && (
        <div className="flex gap-3 text-sm">
          {before && (
            <Link href={`/admin/feedback?${new URLSearchParams({ ...(kind ? { kind } : {}), ...(status ? { status } : {}) })}`} className="underline underline-offset-4">
              Newest
            </Link>
          )}
          {older && (
            <Link href={`/admin/feedback${older}`} className="underline underline-offset-4">
              Older
            </Link>
          )}
        </div>
      )}
    </Section>
  )
}
