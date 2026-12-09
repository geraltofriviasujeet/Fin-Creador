import type { Metadata } from "next"
import { Suspense } from "react"
import { DayBars, LoadError, MiniTable, PageHeader, Section, ShareBar, Skeleton, Stat, Stats, csvPpl, dayLabel, pc, platformName, ppl } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { csvFilename } from "@/lib/admin/csv"
import { loadSignals, loadUsers } from "@/lib/admin/data"
import { type AdminRange, pickRange } from "@/lib/admin/range"
import type { AdminUsers } from "@/lib/admin/schema"

export const metadata: Metadata = { title: "Users & retention" }

const METHOD: Record<string, string> = { email: "Email", google: "Google", apple: "Apple", other: "Other" }

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  const range = pickRange((await searchParams).range)
  return (
    <Suspense key={range} fallback={<Skeleton />}>
      <Users range={range} />
    </Suspense>
  )
}

type Cell = AdminUsers["cohorts"][number]["d1"]
const cellText = (c: Cell) => (c.ready ? pc(c.pct) : "Not yet")
const cellCsv = (c: Cell) => (c.ready ? (c.pct ?? "<5") : "not yet")

async function Users({ range }: { range: AdminRange }) {
  const [result, signals] = await Promise.all([loadUsers(range), loadSignals(range)])
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="users and retention" />
  const u = result.data
  const f = u.funnel
  // The 15a-2c signals; "couldn't load" for those parts only.
  const sig = signals.status === "ok" ? signals.data : null
  const thisWeek = sig?.deletions.at(-1)
  const funnel = [
    { step: "Signed up", people: f.signed_up, pct: f.signed_up === 0 ? null : 100, note: "" },
    { step: "Finished the tour", people: sig?.tour.people ?? null, pct: sig?.tour.pct ?? null, note: sig ? "reached the last welcome card" : "couldn’t load" },
    { step: "Added a first account", people: f.account.people, pct: f.account.pct, note: "" },
    { step: "First expense within 24 h", people: f.expense_24h.people, pct: f.expense_24h.pct, note: "" },
    { step: "Active on day 7", people: f.active_day7.people, pct: f.active_day7.pct, note: `of ${ppl(f.active_day7.base)} who reached day 7` },
  ]

  return (
    <>
      <PageHeader title="Users & retention" path="/admin/users" range={range} from={u.from} today={u.today} />
      <Stats label="Active people">
        <Stat label="DAU (today)" value={ppl(u.active.dau)} />
        <Stat label="WAU (7 days)" value={ppl(u.active.wau)} />
        <Stat label="MAU (30 days)" value={ppl(u.active.mau)} />
        <Stat label="Stickiness" value={pc(u.active.stickiness)} hint="Average DAU ÷ MAU, last 30 days" />
      </Stats>
      <Stats label="Accounts">
        <Stat label={`Sign-ups, ${range} days`} value={ppl(u.signups.total)} />
        <Stat label="Inactive 14+ days" value={ppl(u.inactive_14d)} hint="Accounts older than 14 days, no app open in 14" />
        <Stat label="Deletions this week" value={thisWeek ? ppl(thisWeek.count) : "—"} hint="Monday to today, UTC" />
        <Stat label="Day-7 active" value={pc(f.active_day7.pct)} hint="Of sign-ups in the range who reached day 7" />
      </Stats>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section id="signups-daily" title="Sign-ups per day" description="Your days. Striped: fewer than 5.">
          <DayBars label={`Sign-ups per day, last ${range} days`} days={u.signups.daily.map((d) => ({ day: d.day, count: d.total }))} />
          <MiniTable
            label="Sign-ups per day by method"
            head={["Day", "Email", "Google", "Apple", "Other", "Total"]}
            rows={u.signups.daily
              .filter((d) => d.total !== 0)
              .reverse()
              .map((d) => [dayLabel(d.day), ppl(d.email), ppl(d.google), ppl(d.apple), ppl(d.other), ppl(d.total)])}
            csv={{
              filename: csvFilename("admin-signups-daily", `${range}d`),
              head: ["Day", "Email", "Google", "Apple", "Other", "Total"],
              rows: u.signups.daily.map((d) => [d.day, csvPpl(d.email), csvPpl(d.google), csvPpl(d.apple), csvPpl(d.other), csvPpl(d.total)]),
            }}
          />
        </Section>
        <div className="grid content-start gap-4">
          <Section id="signups-method" title="Sign-ups by method" description="How the account was made.">
            <MiniTable
              label="Sign-ups by method"
              head={["Method", "People"]}
              rows={u.signups.methods.map((m) => [METHOD[m.method] ?? m.method, ppl(m.people)])}
              csv={{ filename: csvFilename("admin-signups-method", `${range}d`), rows: u.signups.methods.map((m) => [METHOD[m.method] ?? m.method, csvPpl(m.people)]) }}
            />
          </Section>
          <Section id="signups-platform" title="Sign-ups by platform" description="The platform of each person’s first app open (kept 90 days).">
            <MiniTable
              label="Sign-ups by platform"
              head={["Platform", "People"]}
              rows={u.signups.platforms.map((p) => [platformName(p.platform), ppl(p.people)])}
              csv={{ filename: csvFilename("admin-signups-platform", `${range}d`), rows: u.signups.platforms.map((p) => [platformName(p.platform), csvPpl(p.people)]) }}
            />
          </Section>
        </div>
      </div>

      <Section id="funnel" title="Activation funnel" description="People who signed up in the range. Each step is a share of sign-ups, not of the step before.">
        <MiniTable
          label="Activation funnel"
          head={["Step", "People", "Share", ""]}
          rows={funnel.map((s) => [
            <span key="s">
              {s.step}
              {s.note && <span className="text-xs text-muted-foreground"> · {s.note}</span>}
            </span>,
            s.note === "couldn’t load" ? "—" : ppl(s.people),
            s.note === "couldn’t load" ? "—" : pc(s.pct),
            <ShareBar key="b" value={s.pct} label={`${s.step}: share of sign-ups`} />,
          ])}
          csv={{
            filename: csvFilename("admin-funnel", `${range}d`),
            head: ["Step", "People", "Share %"],
            rows: funnel.map((s) => [s.step, s.note === "couldn’t load" ? null : csvPpl(s.people), s.pct]),
          }}
        />
        <p className="text-xs text-muted-foreground">Finished the tour is recorded from the 15a-2c release on; earlier sign-ups count as not finished.</p>
      </Section>

      <Section id="cohorts" title="Weekly cohort retention" description="By the week of each person’s own sign-up day: active on day 1, 7 and 30 after it. “Not yet”: someone in the week hasn’t reached that day.">
        {u.cohorts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody signed up in the range.</p>
        ) : (
          <MiniTable
            label="Weekly cohort retention"
            head={["Week of", "People", "D1", "D7", "D30"]}
            rows={u.cohorts.map((c) => [dayLabel(c.week), ppl(c.size), cellText(c.d1), cellText(c.d7), cellText(c.d30)])}
            csv={{ filename: csvFilename("admin-cohorts", `${range}d`), head: ["Week of", "People", "D1 %", "D7 %", "D30 %"], rows: u.cohorts.map((c) => [c.week, csvPpl(c.size), cellCsv(c.d1), cellCsv(c.d7), cellCsv(c.d30)]) }}
          />
        )}
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section id="dau" title="Daily active people" description="Striped: fewer than 5.">
          <DayBars label={`Daily active people, last ${range} days`} days={u.active.daily} />
        </Section>
        <Section id="deletions" title="Account deletions per week" description="Counted when an account is deleted (UTC days); nothing else is kept about it.">
          {sig === null ? (
            <LoadError what="account deletions" />
          ) : (
            <MiniTable
              label="Account deletions per week"
              head={["Week of", "Deletions"]}
              rows={[...sig.deletions].reverse().map((w) => [dayLabel(w.week), ppl(w.count)])}
              csv={{ filename: csvFilename("admin-deletions", `${range}d`), head: ["Week of", "Deletions"], rows: sig.deletions.map((w) => [w.week, csvPpl(w.count)]) }}
            />
          )}
        </Section>
      </div>
    </>
  )
}
