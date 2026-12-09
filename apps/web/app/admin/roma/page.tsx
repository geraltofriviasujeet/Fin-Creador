import type { Metadata } from "next"
import { Suspense } from "react"
import { DayBars, LoadError, MiniTable, Section, Skeleton, Stat, Stats, n, when } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { loadRomaQuality, loadSharedAnswers } from "@/lib/admin/data"
import { THUMBS_DOWN_REASONS, happyPercent } from "@/lib/admin/schema"

export const metadata: Metadata = { title: "Roma" }

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 })
const pct = (v: number | null) => (v === null ? "—" : `${v}%`)

export default function AdminRomaPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-(--fc-tracking-heading)">Roma quality</h1>
      <Suspense fallback={<Skeleton />}>
        <Quality />
      </Suspense>
      <Suspense fallback={<Skeleton />}>
        <Shared />
      </Suspense>
    </>
  )
}

async function Quality() {
  const result = await loadRomaQuality()
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="Roma quality" />
  const { ratings: r, reasons, daily, spend } = result.data
  const downTotal = reasons.reduce((s, x) => s + x.count, 0)
  const capShare = spend.cap_usd ? Math.min(100, Math.round((spend.month_usd / spend.cap_usd) * 100)) : null

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section id="ratings" title="Ratings" description="👍 and 👎 on answers, by when they were last set.">
        <Stats label="Ratings, last 7 days">
          <Stat label="👍 7 days" value={n(r.up7)} />
          <Stat label="👎 7 days" value={n(r.down7)} />
          <Stat label="Happy, 7 days" value={pct(happyPercent(r.up7, r.down7))} />
        </Stats>
        <Stats label="Ratings, last 30 days">
          <Stat label="👍 30 days" value={n(r.up30)} />
          <Stat label="👎 30 days" value={n(r.down30)} />
          <Stat label="Happy, 30 days" value={pct(happyPercent(r.up30, r.down30))} />
        </Stats>
      </Section>
      <Section id="reasons" title="Why 👎" description="Last 30 days.">
        {reasons.length === 0 ? (
          <p className="text-sm text-muted-foreground">No thumbs-down in the last 30 days.</p>
        ) : (
          <MiniTable
            label="Thumbs-down reasons"
            head={["Reason", "Count", "Share"]}
            rows={reasons.map((x) => [THUMBS_DOWN_REASONS[x.reason] ?? x.reason, n(x.count), `${Math.round((x.count / downTotal) * 100)}%`])}
          />
        )}
      </Section>
      <Section id="questions" title="Questions per day, last 30 days">
        <DayBars label="Roma questions per day, last 30 days" days={daily} />
      </Section>
      <Section id="spend" title="AI spend this month" description="UTC calendar month, as the provider bills; against the monthly cap for everyone.">
        <p className="font-heading text-2xl font-semibold tabular-nums">
          {USD.format(spend.month_usd)}
          <span className="text-base font-normal text-muted-foreground"> of {spend.cap_usd === null ? "no cap set" : USD.format(spend.cap_usd)}</span>
        </p>
        {capShare !== null && (
          <div
            role="meter"
            aria-label="Share of the monthly cap used"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={capShare}
            aria-valuetext={`${capShare}% of the cap`}
            className="h-2 overflow-hidden rounded-full bg-canvas"
          >
            <span className="block h-full rounded-full bg-brand-deep" style={{ width: `${capShare}%` }} />
          </div>
        )}
      </Section>
    </div>
  )
}

async function Shared() {
  const result = await loadSharedAnswers()
  // The quality section above already shows the sign-in step.
  if (result.status === "reauth") return null
  if (result.status === "error") return <LoadError what="shared answers" />

  return (
    <Section id="shared" title="Answers people shared" description="Only answers the person chose to share with the builder; nothing about who sent them.">
      {result.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody has shared an answer yet.</p>
      ) : (
        <ul className="grid gap-3">
          {result.data.map((a) => (
            <li key={a.id} className="grid gap-1.5 rounded-xl border border-line p-3">
              <p className="text-xs text-muted-foreground">
                {when(a.shared_at)}
                {a.reason && ` · 👎 ${THUMBS_DOWN_REASONS[a.reason] ?? a.reason}`}
              </p>
              <p className="text-sm font-semibold whitespace-pre-wrap">{a.question}</p>
              <p className="text-sm whitespace-pre-wrap text-muted-foreground">{a.answer}</p>
              {a.comment && <p className="rounded-lg bg-canvas px-2 py-1.5 text-sm whitespace-pre-wrap">“{a.comment}”</p>}
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
