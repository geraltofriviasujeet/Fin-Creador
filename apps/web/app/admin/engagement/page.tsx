import type { Metadata } from "next"
import { Suspense } from "react"
import { LoadError, MiniTable, PageHeader, Section, ShareBar, Skeleton, Stat, Stats, StackedDayBars, csvPpl, n, pc, ppl } from "@/components/admin/parts"
import { CsvButton } from "@/components/admin/csv-button"
import { Reauth } from "@/components/admin/reauth-step"
import { csvFilename } from "@/lib/admin/csv"
import { loadEngagement, loadSignals } from "@/lib/admin/data"
import { type AdminRange, pickRange } from "@/lib/admin/range"

export const metadata: Metadata = { title: "Engagement & features" }

/** What "used" means for each feature: a new row of it in the range (migration 20261212120000). */
const FEATURE: Record<string, { label: string; source: string }> = {
  expenses: { label: "Added an expense", source: "a new expense (not an edit)" },
  upi_import: { label: "UPI import", source: "a statement import" },
  budgets: { label: "Budgets", source: "a new budget" },
  goals: { label: "Goals", source: "a new goal" },
  loans: { label: "Loans & cards", source: "a new loan, card or borrowing" },
  investments: { label: "Investments", source: "a new holding or fixed deposit" },
  sip: { label: "SIP", source: "a new SIP" },
  roma: { label: "Roma", source: "a question that reached the model" },
  feedback: { label: "Sent feedback", source: "Settings → Send feedback" },
  app_lock: { label: "App lock on", source: "of phones that reported it" },
  reminders: { label: "Reminders on", source: "of phones that reported it" },
}

const ENTRY_SERIES = [
  { key: "expense", label: "Expenses" },
  { key: "income", label: "Income" },
  { key: "transfer", label: "Transfers" },
] as const

export default async function AdminEngagementPage({ searchParams }: PageProps<"/admin/engagement">) {
  const range = pickRange((await searchParams).range)
  return (
    <Suspense key={range} fallback={<Skeleton />}>
      <Engagement range={range} />
    </Suspense>
  )
}

async function Engagement({ range }: { range: AdminRange }) {
  const [result, signals] = await Promise.all([loadEngagement(range), loadSignals(range)])
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="engagement" />
  const e = result.data
  const totals = e.entries.reduce((t, d) => ({ expense: t.expense + d.expense, income: t.income + d.income, transfer: t.transfer + d.transfer }), { expense: 0, income: 0, transfer: 0 })
  const label = (key: string) => FEATURE[key]?.label ?? key
  // App lock and reminders (15a-2c): a share of phone users who reported them, not of everyone active.
  const settings = signals.status === "ok" ? signals.data.settings : null
  const features = e.features.map((f) =>
    !f.tracked && settings && (f.feature === "app_lock" || f.feature === "reminders")
      ? { feature: f.feature, tracked: true as const, people: settings[f.feature].people, pct: settings[f.feature].pct }
      : f,
  )

  return (
    <>
      <PageHeader title="Engagement & features" path="/admin/engagement" range={range} from={e.from} today={e.today} />
      <Stats label="Entries in the range">
        <Stat label="Active people" value={ppl(e.active)} />
        <Stat label="Expenses added" value={n(totals.expense)} />
        <Stat label="Income added" value={n(totals.income)} />
        <Stat label="Transfers added" value={n(totals.transfer)} />
      </Stats>

      <Section id="features" title="Feature use" description="Share of people active in the range who used each feature in it: made something new with it.">
        <MiniTable
          label="Feature use"
          head={["Feature", "People", "Share of active", ""]}
          rows={features.map((f) =>
            f.tracked
              ? [
                  <span key="l">
                    {label(f.feature)} <span className="text-xs text-muted-foreground">· {FEATURE[f.feature]?.source}</span>
                  </span>,
                  ppl(f.people),
                  pc(f.pct),
                  <ShareBar key="b" value={f.pct} label={`${label(f.feature)}: share of active people`} />,
                ]
              : [label(f.feature), "—", "Couldn’t load", ""]
          )}
          csv={{
            filename: csvFilename("admin-feature-use", `${range}d`),
            head: ["Feature", "People", "Share of active %"],
            rows: features.map((f) => (f.tracked ? [label(f.feature), csvPpl(f.people), f.pct] : [label(f.feature), null, null])),
          }}
        />
        <p className="text-xs text-muted-foreground">
          App lock and reminders are phone settings: a share of the {settings ? ppl(settings.reporting) : "—"} people whose phone reported them in the range (from the 15a-2c
          build on), by each one’s latest report. Reminders on: at least one reminder on and notifications allowed.
        </p>
      </Section>

      <Section
        id="entries"
        title="Entries added per day"
        description="New entries by type, your days. Counts only; edits are not counted."
        actions={
          <CsvButton
            label="entries added per day"
            filename={csvFilename("admin-entries-daily", `${range}d`)}
            head={["Day", "Expenses", "Income", "Transfers"]}
            rows={e.entries.map((d) => [d.day, d.expense, d.income, d.transfer])}
          />
        }
      >
        <StackedDayBars label={`Entries added per day, last ${range} days`} series={ENTRY_SERIES} days={e.entries} />
      </Section>
    </>
  )
}
