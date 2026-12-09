import type { Metadata } from "next"
import { Suspense } from "react"
import { DayBars, LoadError, MiniTable, Section, Skeleton, Stat, Stats, n } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { loadOverview } from "@/lib/admin/data"

export const metadata: Metadata = { title: "Overview" }

const PLATFORM: Record<string, string> = { web: "Web", android: "Android", ios: "iOS" }
const platformName = (p: string) => PLATFORM[p] ?? p

export default function AdminOverviewPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-(--fc-tracking-heading)">Overview</h1>
      <Suspense fallback={<Skeleton />}>
        <Overview />
      </Suspense>
    </>
  )
}

async function Overview() {
  const result = await loadOverview()
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="the overview" />
  const o = result.data

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section id="signups" title="Sign-ups">
        <Stats label="Sign-ups">
          <Stat label="Total" value={n(o.signups.total)} />
          <Stat label="Last 7 days" value={n(o.signups.last7)} />
          <Stat label="Last 30 days" value={n(o.signups.last30)} />
        </Stats>
      </Section>
      <Section id="active" title="Active people" description="Opened the app or loaded the web, by each person’s own day.">
        <Stats label="Active people">
          <Stat label="Today" value={n(o.active.today)} />
          <Stat label="Last 7 days" value={n(o.active.last7)} />
          <Stat label="Last 30 days" value={n(o.active.last30)} />
        </Stats>
      </Section>
      <Section id="daily-active" title="Daily active, last 30 days" className="lg:col-span-2">
        <DayBars label="Daily active people, last 30 days" days={o.daily} />
      </Section>
      <Section id="platforms" title="By platform" description="People active on each platform.">
        {o.platforms.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody has opened the app in the last 30 days.</p>
        ) : (
          <MiniTable
            label="Active people by platform"
            head={["Platform", "Today", "7 days", "30 days"]}
            rows={o.platforms.map((p) => [platformName(p.platform), n(p.today), n(p.last7), n(p.last30)])}
          />
        )}
      </Section>
      <Section id="versions" title="App versions in use" description="Last 7 days; the web shows its build id.">
        {o.versions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No app opens in the last 7 days.</p>
        ) : (
          <MiniTable
            label="App versions in use"
            head={["Platform · version", "People"]}
            rows={o.versions.map((v) => [`${platformName(v.platform)} · ${v.app_version}`, n(v.users)])}
          />
        )}
      </Section>
    </div>
  )
}
