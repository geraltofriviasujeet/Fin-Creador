import type { Metadata } from "next"
import { Suspense } from "react"
import { redirect } from "next/navigation"
import { buildInvestmentsView, loadInvestmentsData } from "@fin-creador/api"
import { INVESTMENTS_HEADER, type InvestmentTab, readInvestmentTab } from "@/components/investments/display"
import { InvestmentsPageView, InvestmentsSkeleton } from "@/components/investments/investments-view"
import { PageHeader } from "@/components/shell/app-shell"
import { FormMessage } from "@/components/ui/field"
import { createClient } from "@/lib/supabase/server"

export const metadata: Metadata = { title: "Investments" }

// Investments page (Sprint 7): a holdings tracker, read as the signed-in user (RLS). Value and
// profit are computed in packages/domain from the stored units, buy prices and the last
// closing prices (BSE close, AMFI NAV); nothing here is a live price.
type SearchParams = Promise<Record<string, string | string[] | undefined>>

export default function InvestmentsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<InvestmentsSkeleton />}>
      <InvestmentsContent searchParams={searchParams} />
    </Suspense>
  )
}

async function InvestmentsContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const tab: InvestmentTab = readInvestmentTab(params.tab)
  // "Record this SIP" from Overview's Coming up (14.8c): ?sip=<id>&on=<date>.
  const sipId = typeof params.sip === "string" ? params.sip : null
  const on = typeof params.on === "string" ? params.on : null
  const supabase = await createClient()
  const data = await loadInvestmentsData(supabase)
  if (!data.ok && data.reason === "unauthenticated") redirect(`/sign-in?next=${encodeURIComponent(tab === "all" ? "/investments" : `/investments?tab=${tab}`)}`)
  if (!data.ok) {
    return (
      <>
        <PageHeader {...INVESTMENTS_HEADER} />
        <FormMessage tone="error">
          We couldn&apos;t load your investments. Check your connection.{" "}
          <a href="/investments" className="font-semibold underline underline-offset-4">
            Try again
          </a>
        </FormMessage>
      </>
    )
  }
  return <InvestmentsPageView view={buildInvestmentsView(data.data)} tab={tab} recordSip={sipId && on ? { sipId, date: on } : undefined} />
}
