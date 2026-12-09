import type { Metadata } from "next"
import { Suspense } from "react"
import { DayBars, LoadError, MiniTable, PageHeader, Section, Skeleton, Stat, Stats, n, platformName, ppl } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { csvFilename } from "@/lib/admin/csv"
import { loadErrors } from "@/lib/admin/data"
import { type AdminRange, pickRange } from "@/lib/admin/range"

export const metadata: Metadata = { title: "Errors" }

export default async function AdminErrorsPage({ searchParams }: PageProps<"/admin/errors">) {
  const range = pickRange((await searchParams).range)
  return (
    <Suspense key={range} fallback={<Skeleton />}>
      <Errors range={range} />
    </Suspense>
  )
}

async function Errors({ range }: { range: AdminRange }) {
  const result = await loadErrors(range)
  if (result.status === "reauth") return <Reauth />
  if (result.status === "error") return <LoadError what="errors" />
  const e = result.data
  const byPlatform = (p: string) => e.platforms.find((x) => x.platform === p)?.count ?? 0

  return (
    <>
      <PageHeader title="Errors" path="/admin/errors" range={range} from={e.from} today={e.today} />
      <Stats label="Failed requests">
        <Stat label="Failed requests" value={n(e.total)} hint="Saves, sign-ins and Roma" />
        <Stat label="People affected" value={ppl(e.people)} hint="Signed in when it failed" />
        <Stat label="Web" value={n(byPlatform("web"))} />
        <Stat label="Android · iOS" value={`${n(byPlatform("android"))} · ${n(byPlatform("ios"))}`} />
      </Stats>
      <Section id="error-daily" title="Failed requests per day" description="Where it failed and the code only; never what was being saved.">
        <DayBars label={`Failed requests per day, last ${range} days`} days={e.daily} />
      </Section>
      <Section id="error-groups" title="By error and screen" description="The 100 most frequent in the range.">
        {e.groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No errors in the range.</p>
        ) : (
          <MiniTable
            label="Errors by code and screen"
            head={["Code", "Screen", "Platform · version", "Count"]}
            rows={e.groups.map((g) => [
              <code key="c" className="text-xs">
                {g.error_code}
              </code>,
              <span key="s" className="text-xs">
                {g.screen}
              </span>,
              `${platformName(g.platform)} · ${g.app_version}`,
              n(g.count),
            ])}
            csv={{
              filename: csvFilename("admin-errors", `${range}d`),
              head: ["Code", "Screen", "Platform", "Version", "Count"],
              rows: e.groups.map((g) => [g.error_code, g.screen, platformName(g.platform), g.app_version, g.count]),
            }}
          />
        )}
      </Section>
    </>
  )
}
