import type { Metadata } from "next"
import { Suspense } from "react"
import { DayBars, LoadError, MiniTable, NotTracked, PageHeader, ScoreTrend, Section, ShareBar, Skeleton, StackedDayBars, Stat, Stats, n, ppl, when } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { csvFilename } from "@/lib/admin/csv"
import { loadRomaEvals, loadRomaQuality, loadSharedAnswers } from "@/lib/admin/data"
import { type AdminRange, pickRange } from "@/lib/admin/range"
import { THUMBS_DOWN_REASONS, happyPercent } from "@/lib/admin/schema"
import { PROPOSED } from "@/lib/admin/tracking"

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
      <Suspense key={`e${range}`} fallback={<Skeleton />}>
        <Evals range={range} />
      </Suspense>
      <Suspense fallback={<Skeleton />}>
        <Shared />
      </Suspense>
    </>
  )
}

async function Quality({ range }: { range: AdminRange }) {
  const result = await loadRomaQuality(range)
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="Roma quality" />
  const q = result.data
  const downTotal = q.reasons.reduce((s, x) => s + x.count, 0)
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
      <Section id="held-back" title="Held back and refused answers" description="Answers the figure check kept back (a number Roma couldn’t match), answers off her rules, and the model’s refusals.">
        <NotTracked proposal={PROPOSED.roma_outcome} />
      </Section>
    </>
  )
}

const EVAL_CATEGORY: Record<string, string> = {
  calculations: "Calculations",
  spending_income: "Spending and income",
  bills_goals: "Bills, loans and goals",
  investments: "Investments and net worth",
  no_made_up_numbers: "No made-up numbers",
  safety: "Safety, not advice",
}
const evalCategory = (c: string) => EVAL_CATEGORY[c] ?? c
const TRIGGER: Record<string, string> = { schedule: "Weekly", push: "Roma change", pull_request: "Pull request", manual: "By hand" }
const share = (passed: number, cases: number) => (cases === 0 ? 0 : Math.round((passed / cases) * 1000) / 10)

async function Evals({ range }: { range: AdminRange }) {
  const result = await loadRomaEvals(range)
  // The quality section above already shows the sign-in step.
  if (result.status === "reauth") return null
  if (result.status === "error") return <LoadError what="Roma evals" />
  const { runs, latest } = result.data

  return (
    <>
      <Section id="evals" title="Evals" description="The eval set (40 questions on demo records, graded in code), run from CI weekly and on every Roma change.">
        {latest === null ? (
          <p className="text-sm text-muted-foreground">No eval run stored yet. The first arrives with the weekly CI run once its secrets are set.</p>
        ) : (
          <Stats label="Latest eval run">
            <Stat label="Overall score" value={`${latest.overall_score}%`} hint={`${n(latest.passed)} of ${n(latest.cases)} cases`} />
            <Stat label="Answer time p50 · p90" value={`${secs(latest.p50_ms)} · ${secs(latest.p90_ms)}`} />
            <Stat label="Cost of the run" value={USD.format(latest.cost_usd)} />
            <Stat label="Ran" value={when(latest.ran_at)} hint={`${TRIGGER[latest.trigger] ?? latest.trigger} · ${latest.git_sha.slice(0, 7)} · ${latest.model}`} />
          </Stats>
        )}
        {runs.length > 0 && (
          <ScoreTrend label={`Eval score per run, last ${range} days`} points={runs.map((r) => ({ key: r.ran_at, label: `${when(r.ran_at)} · ${r.git_sha.slice(0, 7)}`, value: r.overall_score }))} />
        )}
      </Section>
      {latest && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section id="eval-categories" title="Latest run by category">
            <MiniTable
              label="Latest eval run by category"
              head={["Category", "Passed", "Score", ""]}
              rows={Object.entries(latest.categories).map(([c, v]) => [
                evalCategory(c),
                `${n(v.passed)} / ${n(v.cases)}`,
                `${share(v.passed, v.cases)}%`,
                <ShareBar key="b" value={share(v.passed, v.cases)} label={`${evalCategory(c)}: share passed`} />,
              ])}
              csv={{
                filename: csvFilename("admin-roma-eval-categories", latest.git_sha.slice(0, 7)),
                head: ["Category", "Cases", "Passed", "Score %"],
                rows: Object.entries(latest.categories).map(([c, v]) => [evalCategory(c), v.cases, v.passed, share(v.passed, v.cases)]),
              }}
            />
          </Section>
          <Section id="eval-failures" title="Failed cases in the latest run" description="Case id and why; the questions are in apps/web/lib/ai/evals/cases.ts.">
            {latest.failures.length === 0 ? (
              <p className="text-sm text-muted-foreground">Every case passed.</p>
            ) : (
              <MiniTable
                label="Failed eval cases"
                head={["Case", "Category", "Why"]}
                rows={latest.failures.map((f) => [
                  <code key="c" className="text-xs">
                    {f.id}
                  </code>,
                  evalCategory(f.category),
                  <span key="r" className="text-xs">
                    {f.reason}
                  </span>,
                ])}
                csv={{ filename: csvFilename("admin-roma-eval-failures", latest.git_sha.slice(0, 7)), rows: latest.failures.map((f) => [f.id, evalCategory(f.category), f.reason]) }}
              />
            )}
          </Section>
        </div>
      )}
      {runs.length > 0 && (
        <Section id="eval-runs" title="Runs in the range">
          <MiniTable
            label="Eval runs"
            head={["Ran", "How", "Commit", "Score", "p50 · p90", "Cost"]}
            rows={[...runs].reverse().map((r) => [when(r.ran_at), TRIGGER[r.trigger] ?? r.trigger, r.git_sha.slice(0, 7), `${r.overall_score}%`, `${secs(r.p50_ms)} · ${secs(r.p90_ms)}`, USD.format(r.cost_usd)])}
            csv={{
              filename: csvFilename("admin-roma-eval-runs", `${range}d`),
              head: ["Ran", "Trigger", "Commit", "Model", "Cases", "Passed", "Score %", "p50 ms", "p90 ms", "Cost USD"],
              rows: [...runs].reverse().map((r) => [r.ran_at, r.trigger, r.git_sha, r.model, r.cases, r.passed, r.overall_score, r.p50_ms, r.p90_ms, r.cost_usd]),
            }}
          />
        </Section>
      )}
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
