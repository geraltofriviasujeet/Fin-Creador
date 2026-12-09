import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"
import { DayBars, LoadError, MiniTable, PageHeader, Section, Skeleton, Stat, Stats, csvPpl, n, platformName, ppl } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { csvFilename } from "@/lib/admin/csv"
import { loadOverview } from "@/lib/admin/data"
import { type AdminRange, pickRange, rangeHref } from "@/lib/admin/range"

export const metadata: Metadata = { title: "Overview" }

export default async function AdminOverviewPage({ searchParams }: PageProps<"/admin">) {
  const range = pickRange((await searchParams).range)
  return (
    <Suspense key={range} fallback={<Skeleton />}>
      <Overview range={range} />
    </Suspense>
  )
}

async function Overview({ range }: { range: AdminRange }) {
  const result = await loadOverview(range)
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="the overview" />
  const o = result.data

  return (
    <>
      <PageHeader title="Overview" path="/admin" range={range} from={o.from} today={o.today} />
      <Stats label="People">
        <Stat label="Accounts" value={ppl(o.people.total)} />
        <Stat label={`New in ${range} days`} value={ppl(o.people.new)} />
        <Stat label="Active today (DAU)" value={ppl(o.active.dau)} />
        <Stat label={`Active in ${range} days`} value={ppl(o.active.range)} />
      </Stats>
      <Stats label="In the range">
        <Stat label="Roma questions" value={n(o.events.roma_questions)} />
        <Stat label="Feedback messages" value={n(o.events.feedback)} hint={`${n(o.events.feedback_new)} new in the inbox`} />
        <Stat label="Failed requests" value={n(o.events.errors)} />
        <Stat label="Active 7 / 30 days" value={`${ppl(o.active.wau)} / ${ppl(o.active.mau)}`} />
      </Stats>
      <Section id="daily-active" title="Daily active people" description="Opened the app or loaded the web, by each person’s own day. Striped: fewer than 5.">
        <DayBars label={`Daily active people, last ${range} days`} days={o.daily} />
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section id="platforms" title="By platform" description="People active on each platform in the range.">
          {o.platforms.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody opened the app in the range.</p>
          ) : (
            <MiniTable
              label="Active people by platform"
              head={["Platform", "People"]}
              rows={o.platforms.map((p) => [platformName(p.platform), ppl(p.people)])}
              csv={{ filename: csvFilename("admin-platforms", `${range}d`), rows: o.platforms.map((p) => [platformName(p.platform), csvPpl(p.people)]) }}
            />
          )}
        </Section>
        <Section id="versions" title="App versions in use" description="People on each version in the range; the web shows its build id.">
          {o.versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No app opens in the range.</p>
          ) : (
            <MiniTable
              label="App versions in use"
              head={["Platform · version", "People"]}
              rows={o.versions.map((v) => [`${platformName(v.platform)} · ${v.app_version}`, ppl(v.people)])}
              csv={{ filename: csvFilename("admin-versions", `${range}d`), rows: o.versions.map((v) => [`${platformName(v.platform)} · ${v.app_version}`, csvPpl(v.people)]) }}
            />
          )}
        </Section>
      </div>
      <p className="text-xs text-muted-foreground">
        Groups of fewer than 5 people show “&lt;5”. More in{" "}
        <Link href={rangeHref("/admin/users", range)} className="underline underline-offset-4">
          Users &amp; retention
        </Link>
        .
      </p>
    </>
  )
}
