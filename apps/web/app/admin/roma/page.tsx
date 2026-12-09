import type { Metadata } from "next"
import { Suspense } from "react"
import { DayBars, LoadError, MiniTable, PageHeader, Section, Skeleton, StackedDayBars, Stat, Stats, n, ppl, when } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { csvFilename } from "@/lib/admin/csv"
import { loadRomaQuality, loadSharedAnswers, loadSignals } from "@/lib/admin/data"
import { type AdminRange, pickRange } from "@/lib/admin/range"
import { THUMBS_DOWN_REASONS, happyPercent } from "@/lib/admin/schema"

export const metadata: Metadata = { title: "Roma" }

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 })
const pct = (v: number | null) => (v === null ? "—" : `${v}%`)
const secs = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`)
const RATING_SERIES = [
  { key: "up", label: "👍" },
  { key: "down", label: "👎" },
] as const

export default async function AdminRomaPage({ searchParams }: PageProps<"/admin/roma">) {
  const range = pickRange((await searchParams).range)
  return (
    <>
      <Suspense key={range} fallback={<Skeleton />}>
        <Quality range={range} />
      </Suspense>
      <Suspense fallback={<Skeleton />}>
        <Shared />
      </Suspense>
    </>
  )
}

async function Quality({ range }: { range: AdminRange }) {
  const [result, signals] = await Promise.all([loadRomaQuality(range), loadSignals(range)])
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="Roma quality" />
  const q = result.data
  const downTotal = q.reasons.reduce((s, x) => s + x.count, 0)
  const outcomes = signals.status === "ok" ? signals.data.roma : null
  const ended = outcomes ? outcomes.answered + outcomes.held_back + outcomes.refused + outcomes.error : 0
  const ofEnded = (v: number) => (ended === 0 ? "—" : `${Math.round((v / ended) * 1000) / 10}%`)
  const capShare = q.spend.cap_usd ? Math.min(100, Math.round((q.spend.month_usd / q.spend.cap_usd) * 100)) : null

  return (
    <>
      <PageHeader title="Roma" path="/admin/roma" range={range} from={q.from} today={q.today} />
      <Stats label="Roma in the range">
        <Stat label="Questions" value={n(q.questions.asked)} hint={`From ${ppl(q.questions.people)} people`} />
        <Stat label="👍 rate" value={pct(happyPercent(q.ratings.up, q.ratings.down))} hint={`${n(q.ratings.up)} 👍 · ${n(q.ratings.down)} 👎`} />
        <Stat label="Answer time p50 · p90" value={`${secs(q.latency.p50_ms)} · ${secs(q.latency.p90_ms)}`} hint="Question start to end, on the server" />
        <Stat label="Cost per answer" value={q.cost.avg_usd === null ? "—" : USD.format(q.cost.avg_usd)} hint={q.cost.p50_usd === null ? undefined : `Median ${USD.format(q.cost.p50_usd)}`} />
      </Stats>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section id="ratings" title="👍 and 👎 per day" description="By when the rating was last set.">
          <StackedDayBars label={`Roma ratings per day, last ${range} days`} series={RATING_SERIES} days={q.ratings_daily} />
        </Section>
        <Section id="reasons" title="Why 👎">
          {q.reasons.length === 0 ? (
            <p className="text-sm text-muted-foreground">No thumbs-down in the range.</p>
          ) : (
            <MiniTable
              label="Thumbs-down reasons"
              head={["Reason", "Count", "Share"]}
              rows={q.reasons.map((x) => [THUMBS_DOWN_REASONS[x.reason] ?? x.reason, n(x.count), `${Math.round((x.count / downTotal) * 100)}%`])}
              csv={{
                filename: csvFilename("admin-roma-reasons", `${range}d`),
                rows: q.reasons.map((x) => [THUMBS_DOWN_REASONS[x.reason] ?? x.reason, x.count, Math.round((x.count / downTotal) * 100)]),
              }}
            />
          )}
        </Section>
        <Section id="questions" title="Questions per day">
          <DayBars label={`Roma questions per day, last ${range} days`} days={q.daily} />
          <p className="text-xs text-muted-foreground">
            {n(q.questions.stopped_before_call)} more stopped before reaching the model (a limit, or Roma off).
          </p>
        </Section>
        <Section id="spend" title="AI spend this month" description="UTC calendar month, as the provider bills and as the cap counts: Roma and UPI-import categorising.">
          <p className="font-heading text-xl font-semibold tabular-nums">
            {USD.format(q.spend.month_usd)}
            <span className="text-sm font-normal text-muted-foreground"> of {q.spend.cap_usd === null ? "no cap set" : USD.format(q.spend.cap_usd)}</span>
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
          <p className="text-xs text-muted-foreground">
            Roma {USD.format(q.spend.roma_usd)} · imports {USD.format(Math.max(0, q.spend.month_usd - q.spend.roma_usd))} · in the range, Roma answers cost{" "}
            {USD.format(q.cost.total_usd)}
          </p>
        </Section>
      </div>
      <Section
        id="held-back"
        title="How questions ended"
        description="Questions that reached the model. Held back: the figure check (a number Roma couldn’t match) or her rules kept the answer back. Refused: the model refused."
      >
        {outcomes === null ? (
          <LoadError what="Roma outcomes" />
        ) : (
          <MiniTable
            label="How Roma questions ended"
            head={["Outcome", "Questions", "Share"]}
            rows={[
              ["Answered", n(outcomes.answered), ofEnded(outcomes.answered)],
              ["Held back", n(outcomes.held_back), ofEnded(outcomes.held_back)],
              ["Refused", n(outcomes.refused), ofEnded(outcomes.refused)],
              ["Error", n(outcomes.error), ofEnded(outcomes.error)],
              ["Not recorded (before 15a-2c)", n(outcomes.not_recorded), ""],
            ]}
            csv={{
              filename: csvFilename("admin-roma-outcomes", `${range}d`),
              head: ["Outcome", "Questions"],
              rows: [
                ["answered", outcomes.answered],
                ["held_back", outcomes.held_back],
                ["refused", outcomes.refused],
                ["error", outcomes.error],
                ["not_recorded", outcomes.not_recorded],
              ],
            }}
          />
        )}
      </Section>
    </>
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
