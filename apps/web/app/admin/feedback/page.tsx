import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"
import { FeedbackStatus } from "@/components/admin/feedback-status"
import { DayBars, LoadError, MiniTable, PageHeader, Section, Skeleton, Stat, Stats, n, ppl, when } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SelectField } from "@/components/ui/field"
import { csvFilename } from "@/lib/admin/csv"
import { FEEDBACK_PAGE, loadFeedback, loadFeedbackSummary } from "@/lib/admin/data"
import { type AdminRange, DEFAULT_RANGE, pickRange } from "@/lib/admin/range"
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, pickBefore, pickFilter } from "@/lib/admin/schema"

export const metadata: Metadata = { title: "Feedback" }

const KIND: Record<string, string> = { bug: "Bug", idea: "Idea", praise: "Praise", other: "Other" }
const STATUS: Record<string, string> = { new: "New", seen: "Seen", done: "Done" }
const PLATFORM: Record<string, string> = { web: "Web", android: "Android", ios: "iOS" }

export default async function AdminFeedbackPage({ searchParams }: PageProps<"/admin/feedback">) {
  const params = await searchParams
  const range = pickRange(params.range)
  const kind = pickFilter(params.kind, FEEDBACK_KINDS)
  const status = pickFilter(params.status, FEEDBACK_STATUSES)
  const before = pickBefore(params.before)
  return (
    <>
      <PageHeader title="Feedback" path="/admin/feedback" range={range} keep={{ kind, status }} />
      <Suspense key={`s${range}`} fallback={<Skeleton />}>
        <Summary range={range} />
      </Suspense>
      <Suspense key={`i${range}${kind}${status}${before}`} fallback={<Skeleton />}>
        <Inbox range={range} kind={kind} status={status} before={before} />
      </Suspense>
    </>
  )
}

async function Summary({ range }: { range: AdminRange }) {
  const result = await loadFeedbackSummary(range)
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="the feedback summary" />
  const f = result.data
  return (
    <>
      <Stats label="Feedback in the range">
        <Stat label="Messages" value={n(f.messages)} />
        <Stat label="People who sent one" value={ppl(f.senders)} />
        <Stat label="Average rating" value={f.avg_rating === null ? "—" : `${f.avg_rating} ★`} hint={f.avg_rating === null ? "Shown from 5 senders" : undefined} />
        <Stat label="Still new" value={n(f.statuses.find((s) => s.status === "new")?.count ?? 0)} />
      </Stats>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section id="feedback-daily" title="Messages per day">
          <DayBars label={`Feedback messages per day, last ${range} days`} days={f.daily} />
        </Section>
        <Section id="feedback-kinds" title="By kind">
          {f.kinds.length === 0 ? (
            <p className="text-sm text-muted-foreground">No feedback in the range.</p>
          ) : (
            <MiniTable
              label="Feedback by kind"
              head={["Kind", "Messages"]}
              rows={f.kinds.map((k) => [KIND[k.kind] ?? k.kind, n(k.count)])}
              csv={{ filename: csvFilename("admin-feedback-kinds", `${range}d`), rows: f.kinds.map((k) => [KIND[k.kind] ?? k.kind, k.count]) }}
            />
          )}
        </Section>
      </div>
    </>
  )
}

async function Inbox({ range, kind, status, before }: { range: AdminRange; kind: string | null; status: string | null; before: string | null }) {
  const result = await loadFeedback(range, { kind, status, before })
  // The summary above already shows the sign-in step.
  if (result.status === "reauth") return null
  if (result.status === "error") return <LoadError what="feedback" />
  const rows = result.data
  const last = rows[rows.length - 1]
  const older = rows.length === FEEDBACK_PAGE && last ? `?${new URLSearchParams({ ...(range !== DEFAULT_RANGE ? { range: String(range) } : {}), ...(kind ? { kind } : {}), ...(status ? { status } : {}), before: last.created_at })}` : null

  return (
    <Section id="inbox" title="Inbox" description="What people sent from Settings → Send feedback in the range, newest first. Each message is shown as sent, with the sender’s email to reply.">
      <form method="get" className="flex flex-wrap items-end gap-3">
        {range !== DEFAULT_RANGE && <input type="hidden" name="range" value={range} />}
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
            <Link href={`/admin/feedback?${new URLSearchParams({ ...(range !== DEFAULT_RANGE ? { range: String(range) } : {}), ...(kind ? { kind } : {}), ...(status ? { status } : {}) })}`} className="underline underline-offset-4">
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
