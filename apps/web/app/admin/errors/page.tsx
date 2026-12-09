import type { Metadata } from "next"
import { Suspense } from "react"
import { DayBars, LoadError, MiniTable, Section, Skeleton, Stat, Stats, n } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { loadErrors } from "@/lib/admin/data"

export const metadata: Metadata = { title: "Errors" }

const PLATFORM: Record<string, string> = { web: "Web", android: "Android", ios: "iOS" }
const platformName = (p: string) => PLATFORM[p] ?? p

export default function AdminErrorsPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-(--fc-tracking-heading)">Errors</h1>
      <Suspense fallback={<Skeleton />}>
        <Errors />
      </Suspense>
    </>
  )
}

async function Errors() {
  const result = await loadErrors()
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="errors" />
  const e = result.data

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section id="error-totals" title="Failed requests" description="Failed saves, sign-ins and Roma requests: where and the code only.">
        <Stats label="Failed requests">
          <Stat label="Last 7 days" value={n(e.totals.last7)} />
          <Stat label="Last 30 days" value={n(e.totals.last30)} />
        </Stats>
        {e.platforms.length > 0 && (
          <MiniTable
            label="Failed requests by platform"
            head={["Platform", "7 days", "30 days"]}
            rows={e.platforms.map((p) => [platformName(p.platform), n(p.last7), n(p.last30)])}
          />
        )}
      </Section>
      <Section id="error-daily" title="Per day, last 30 days">
        <DayBars label="Failed requests per day, last 30 days" days={e.daily} />
      </Section>
      <Section id="error-groups" title="By error and screen" description="The 100 most frequent in the last 30 days." className="lg:col-span-2">
        {e.groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No errors in the last 30 days.</p>
        ) : (
          <MiniTable
            label="Errors by code and screen"
            head={["Code", "Screen", "Platform · version", "7 days", "30 days"]}
            rows={e.groups.map((g) => [
              <code key="c" className="text-xs">{g.error_code}</code>,
              <span key="s" className="text-xs">{g.screen}</span>,
              `${platformName(g.platform)} · ${g.app_version}`,
              n(g.last7),
              n(g.last30),
            ])}
          />
        )}
      </Section>
    </div>
  )
}
