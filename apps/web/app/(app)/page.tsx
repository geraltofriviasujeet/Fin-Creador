import type { Metadata } from "next"
import { Suspense } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import {
  type HomeData,
  buildGoalsView,
  buildHome,
  buildInvestmentsView,
  buildLoansView,
  buildRecurringView,
  loadGoalsData,
  loadInvestmentsData,
  loadLoansData,
  loadNetWorthData,
  loadDashboardBreakdown,
  loadRecurringData,
  loadSipData,
  loadTransactionPage,
  loadTransactionTotals,
  loadMoneyLeftOn,
  loadSpendLimitInputs,
  loadTodayEntries,
  loadTransactionsContext,
  readDashboardParams,
} from "@fin-creador/api"
import { comparisonFor, monthRange, netWorth } from "@fin-creador/domain"
import { OVERVIEW_HEADER, OverviewSkeleton, OverviewView } from "@/components/dashboard/overview-view"
import { NetWorthCard, NetWorthSkeleton } from "@/components/net-worth/overview-card"
import { UpcomingSection } from "@/components/recurring/upcoming"
import { PageHeader } from "@/components/shell/app-shell"
import { FormMessage } from "@/components/ui/field"
import { createClient } from "@/lib/supabase/server"
import { requestToday } from "@/lib/supabase/today"

export const metadata: Metadata = { title: "Overview" }

type SearchParams = Promise<Record<string, string | string[] | undefined>>

// Overview dashboard (Sprint 5): read as the signed-in user (RLS). Totals come from
// transaction_summary (the same as the Transactions page), charts from dashboard_breakdown,
// periods and comparisons from packages/domain. Nothing is shown that isn't in the data.
export default function OverviewPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <OverviewContent searchParams={searchParams} />
    </Suspense>
  )
}

/** The earliest date the "Recent activity" list looks back to (any period). */
const ALL_TIME_START = "1900-01-01"

async function OverviewContent({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams
  const params = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])))
  const supabase = await createClient()

  // Today is read once for the whole page (the Net worth card shares it) and passed to every
  // loader that needs it.
  const day = await requestToday()
  if (!day.ok) return day.reason === "unauthenticated" ? redirect("/sign-in") : <LoadError />
  const context = await loadTransactionsContext(supabase, day)
  if (!context.ok && context.reason === "unauthenticated") redirect("/sign-in")
  if (!context.ok) return <LoadError />

  const { today, currency } = context.data
  const { period, range, charts } = readDashboardParams(params, today)
  const comparison = comparisonFor(period, range, today)
  // The four cards always show this month, whatever period the charts below use (10a).
  const thisMonth = monthRange(today)
  const monthComparison = comparisonFor("month", thisMonth, today)
  const chartsAreMonth = period === "month"

  const now = new Date()
  const [totals, prevTotals, monthTotals, monthPrevTotals, breakdown, recent, recurring, profile, goals, investments, loans, todayEntries, spendLimit, moneyLeftBefore, sips] = await Promise.all([
    loadTransactionTotals(supabase, { from: range.start, to: range.end }, currency),
    comparison ? loadTransactionTotals(supabase, { from: comparison.previous.start, to: comparison.previous.end }, currency) : null,
    chartsAreMonth ? null : loadTransactionTotals(supabase, { from: thisMonth.start, to: thisMonth.end }, currency),
    chartsAreMonth || !monthComparison
      ? null
      : loadTransactionTotals(supabase, { from: monthComparison.previous.start, to: monthComparison.previous.end }, currency),
    loadDashboardBreakdown(supabase, range, currency),
    loadTransactionPage(supabase, { from: ALL_TIME_START, to: today }, { currency, limit: 5 }),
    loadRecurringData(supabase),
    supabase.from("profiles").select("display_name").maybeSingle(),
    loadGoalsData(supabase, undefined, day),
    loadInvestmentsData(supabase, { accounts: false, day }),
    loadLoansData(supabase, day),
    loadTodayEntries(supabase, today),
    loadSpendLimitInputs(supabase, today),
    // Money left on the same day last month, for the Money left card (optional: left out if it fails).
    monthComparison ? loadMoneyLeftOn(supabase, monthComparison.previous.end, currency) : null,
    loadSipData(supabase),
  ])
  if (!totals.ok || (prevTotals && !prevTotals.ok) || (monthTotals && !monthTotals.ok) || !breakdown.ok || !recent.ok) return <LoadError />
  const month = chartsAreMonth
    ? { range, comparison, totals: totals.totals, prevTotals: prevTotals?.ok ? prevTotals.totals : null }
    : {
        range: thisMonth,
        comparison: monthComparison,
        totals: monthTotals?.ok ? monthTotals.totals : totals.totals, // ok: checked above
        prevTotals: monthPrevTotals?.ok ? monthPrevTotals.totals : null,
      }

  const loansView = loans.ok ? buildLoansView(loans.data) : null
  const goalsView = goals.ok ? buildGoalsView(goals.data) : null
  // Safe to spend (13a PR 5): the phone Home's buildHome on the same data, so both show the
  // same figures. It needs every part; if one failed, the card says so (never a partial figure).
  const home: HomeData | null =
    recurring.ok && loansView && goals.ok && goalsView && !profile.error && todayEntries && spendLimit && sips
      ? buildHome({
          now,
          name: profile.data?.display_name ?? null,
          context: context.data,
          recurring: recurring.data,
          loans: loansView,
          goals: goalsView,
          spending: goals.data.spending,
          todayEntries,
          ...spendLimit,
          sips,
        })
      : null

  // The Recurring card is optional: if it can't load, the rest of the Overview still shows.
  const upcoming = recurring.ok ? (
    <UpcomingSection
      view={buildRecurringView({ ...recurring.data, ...context.data })}
      accounts={context.data.accounts}
      categories={context.data.categories}
      today={today}
      currency={currency}
    />
  ) : null

  return (
    <OverviewView
      context={context.data}
      name={profile.data?.display_name ?? null}
      period={period}
      range={range}
      comparison={comparison}
      totals={totals.totals}
      month={month}
      breakdown={breakdown.data}
      recent={recent.items}
      charts={charts}
      upcoming={upcoming}
      netWorth={
        <Suspense fallback={<NetWorthSkeleton />}>
          <NetWorthSection />
        </Suspense>
      }
      goals={goalsView}
      investments={investments.ok ? buildInvestmentsView(investments.data) : null}
      loans={loansView}
      home={home}
      spendLimit={spendLimit?.spendLimit ?? null}
      moneyLeftBefore={moneyLeftBefore}
    />
  )
}

/** Net worth (8e): loaded on its own so it never slows the rest of the Overview. */
async function NetWorthSection() {
  const day = await requestToday()
  const load = day.ok ? await loadNetWorthData(await createClient(), day) : day
  return load.ok ? <NetWorthCard view={netWorth(load.data)} timeZone={load.timeZone} /> : <NetWorthCard view={null} timeZone={null} />
}

function LoadError() {
  return (
    <>
      <PageHeader title={OVERVIEW_HEADER.title} description={OVERVIEW_HEADER.description} />
      <FormMessage tone="error">
        We couldn’t load your overview.{" "}
        <Link href="/" className="font-semibold underline underline-offset-4">
          Try again
        </Link>
      </FormMessage>
    </>
  )
}
