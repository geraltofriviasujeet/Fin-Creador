"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Menu } from "@base-ui/react/menu"
import { Ellipsis, Plus, Search, X } from "lucide-react"
import { type LedgerItem, type PageCursor, type SpendLimit,
  type RecurringView, type TransactionTotals, type TransactionsContext, type Filters, type Lookup, isInvestmentEntry, isLentEntry, ledgerLookup, PERIODS, TYPE_TABS, filtersToQuery, groupByDay, hasActiveFilters, hasNarrowingFilters, periodLabel, readFilters, toApiFilters } from "@fin-creador/api"
import {
  type DateRange,
  formatPercentFromBasisPoints,
  incomeTrendBasisPoints,
  savingsRateBasisPoints,
} from "@fin-creador/domain"
import { cn } from "cn"
import { loadMoreTransactionsAction } from "@/app/(app)/transactions/actions"
import { UpcomingSection } from "@/components/recurring/upcoming"
import { StatCard } from "@/components/income/stat-card"
import { PageHeader } from "@/components/shell/app-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/button-variants"
import { Card, CardDescription, CardTitle } from "@/components/ui/card"
import { FormMessage, SelectField, TextField } from "@/components/ui/field"
import { EntryIcon, accountChipText, dayHeading, entryKindLabel, entryTitle, money, rangeText, signedAmount } from "./display"
import { UPI_IMPORT_HREF } from "@/components/statements/upi-links"
import { MONEY_LENT_HREF } from "@/components/loans/display"
import { AddEntryDialog, EditEntryDialog, HistoryDialog, RefundEntryDialog, VoidEntryDialog } from "./entry-modals"
import type { EntryType } from "./transaction-form"
import { useAddDeepLink } from "@/lib/use-add-deep-link"
import { SpendLimitButton } from "@/components/spend-limit/spend-limit-dialog"

const ADD_TYPES: readonly EntryType[] = ["expense", "income", "transfer", "refund"]

export const TRANSACTIONS_HEADER = {
  eyebrow: "Money activity",
  title: "Transactions",
  description: "See every rupee coming in and going out.",
}

export type TransactionsViewProps = {
  context: TransactionsContext
  filters: Filters
  range: DateRange
  first: { items: LedgerItem[]; nextCursor: PageCursor | null }
  totals: TransactionTotals
  prevTotals: TransactionTotals | null
  /** Opened from a link (Edit or History on the Income page). */
  open: { kind: "edit" | "history"; entry: LedgerItem } | null
  /** Recurring items for the compact Upcoming card (null when they couldn't load). */
  upcoming: RecurringView | null
  /** The daily spend limit (limit null when none is set); null when it couldn't be read. */
  spendLimit: { limit: SpendLimit | null } | null
}

export function TransactionsView({ context, filters: loaded, range, first, totals, prevTotals, open, upcoming, spendLimit }: TransactionsViewProps) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [navigating, startNavigation] = useTransition()
  const { today, currency } = context

  // Later pages, appended to the first page the server rendered. A new first page (filters
  // changed, or a save refreshed the page) starts again.
  const [pages, setPages] = useState({ first, items: first.items, nextCursor: first.nextCursor })
  if (pages.first !== first) setPages({ first, items: first.items, nextCursor: first.nextCursor })
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState(false)

  const [editing, setEditing] = useState<LedgerItem | null>(open?.kind === "edit" ? open.entry : null)
  const [voiding, setVoiding] = useState<LedgerItem | null>(null)
  const [refunding, setRefunding] = useState<LedgerItem | null>(null)
  const [historyOf, setHistoryOf] = useState<LedgerItem | null>(open?.kind === "history" ? open.entry : null)

  // Filter controls show the new choice at once while the page reloads for it (a new
  // filter set remounts this view, which clears the choice).
  const [chosen, setChosen] = useState<Partial<Filters>>({})
  const f: Filters = { ...loaded, ...chosen }
  const href = (next: Partial<Filters>, more: Record<string, string> = {}) => `${pathname}${filtersToQuery({ ...f, ...next }, more)}`
  // Filters reload the page from the server; the URL keeps links and the back button working.
  const go = (next: Partial<Filters>, scroll = false) => {
    setChosen((c) => ({ ...c, ...next }))
    startNavigation(() => router.replace(href(next), { scroll }))
  }
  // Search results view: a search starts at All time (unless another period was picked) and
  // opens at the top with the results; clearing it goes back to this month.
  const searching = Boolean(loaded.q)
  const [filtersOpen, setFiltersOpen] = useState(() => hasNarrowingFilters(loaded))
  const search = (q: string) => go({ q, period: !loaded.q && f.period === "this-month" ? "all-time" : f.period }, true)
  const clearSearchHref = href({ q: "", period: f.period === "all-time" ? "this-month" : f.period })
  const replaceUrl = (url: string) => window.history.replaceState(null, "", url)
  // The Add dialog: opened by the topbar's ?add= link (read once, then dropped from the URL)
  // or by a button here. Its type lives in state only; a type switch never touches the URL.
  const [addType, setAddType] = useState<EntryType | null>(null)
  useAddDeepLink("/transactions", ADD_TYPES, setAddType)
  const closeAdd = () => setAddType(null)
  // Deep links (?edit= / ?history=) are dropped from the URL once their dialog closes.
  const closeDeepLink = () => (params.get("edit") || params.get("history")) && replaceUrl(href({}))

  const lookup: Lookup = useMemo(() => ledgerLookup(context), [context])

  async function loadMore() {
    if (!pages.nextCursor || loadingMore) return
    setLoadingMore(true)
    setMoreError(false)
    try {
      const next = await loadMoreTransactionsAction({ filters: toApiFilters(loaded, range), currency, cursor: pages.nextCursor })
      if (next.ok) setPages((p) => ({ ...p, items: [...p.items, ...next.items], nextCursor: next.nextCursor }))
      else setMoreError(true)
    } catch {
      setMoreError(true)
    }
    setLoadingMore(false)
  }

  const rows = pages.items
  const groups = groupByDay(rows)
  const incomeTrend = prevTotals ? incomeTrendBasisPoints(totals.incomeMinor, prevTotals.incomeMinor) : null
  const savingsRate = savingsRateBasisPoints(totals)
  // Text about the rows shown follows the loaded filters, not a choice still loading.
  const label = periodLabel(loaded)
  const tabLabel = TYPE_TABS.find((t) => t.value === loaded.type)?.label ?? "All"
  const clearHref = `${pathname}${filtersToQuery(readFilters(new URLSearchParams(), today))}`
  // The exact number of rows, when the totals give it (they never count voided entries,
  // and count other currencies only overall).
  const typeCount = {
    all: totals.incomeCount + totals.expenseCount + totals.refundCount + totals.transferCount + totals.otherCurrencyCount,
    income: totals.incomeCount,
    expense: totals.expenseCount,
    transfer: totals.transferCount,
    refund: totals.refundCount,
  }[loaded.type]
  const exactCount = !loaded.showVoided && (loaded.type === "all" || totals.otherCurrencyCount === 0) ? typeCount : null
  const formProps = { accounts: context.accounts, cardAccounts: context.cardAccounts, categories: context.categories, today }

  const addLink = (type: EntryType, text: string, variant: "primary" | "secondary" = "primary") => (
    <Link href={href({}, { add: type })} scroll={false} className={cn(buttonVariants({ variant, size: "lg" }))}>
      <Plus aria-hidden="true" />
      {text}
    </Link>
  )

  const searchForm = (
    <form
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault()
        const q = new FormData(event.currentTarget).get("q")
        search(typeof q === "string" ? q.trim().slice(0, 100) : "")
      }}
    >
      <label htmlFor="tx-search" className="sr-only">
        Search transactions
      </label>
      <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-subtle" />
      <input
        key={f.q}
        id="tx-search"
        name="q"
        type="search"
        defaultValue={f.q}
        maxLength={100}
        placeholder="Search transactions…"
        className="h-[44px] md:h-11 w-full rounded-lg border border-line-strong bg-surface pr-24 pl-10 text-[16px] text-ink md:text-sm outline-none placeholder:text-muted-subtle focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
      />
      <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center gap-1">
        {f.q && (
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Clear search" onClick={() => go({ q: "", period: f.period === "all-time" ? "this-month" : f.period })}>
            <X aria-hidden="true" />
          </Button>
        )}
        <Button type="submit" variant="secondary" size="sm">
          Search
        </Button>
      </div>
    </form>
  )

  const resultCount = exactCount ?? rows.length
  const resultText = `${resultCount}${exactCount === null && pages.nextCursor ? "+" : ""} ${resultCount === 1 && !pages.nextCursor ? "result" : "results"} for “${loaded.q}”`

  return (
    <>
      <PageHeader
        {...TRANSACTIONS_HEADER}
        actions={
          <div className="flex flex-wrap gap-3">
            {spendLimit && <SpendLimitButton limit={spendLimit.limit} currency={currency} variant="header" />}
            <Link href={UPI_IMPORT_HREF} className={cn(buttonVariants({ variant: "secondary", size: "lg" }))}>
              Import UPI statement
            </Link>
            {addLink("expense", "Add expense")}
          </div>
        }
      />

      {searching && (
        <Card id="search-results" aria-labelledby="search-results-title" className="mb-4 grid gap-4 scroll-mt-24" role="region">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              {/* One line: the count, then the matches' own totals (the database's, for the same filters). */}
              <h2 id="search-results-title" data-testid="search-summary" className="font-heading text-lg font-semibold break-words" aria-live="polite">
                {resultText}
                <span className="font-sans text-sm font-normal text-muted-foreground">
                  {` · ${money(totals.expenseMinor, currency)} spent · ${money(totals.incomeMinor, currency)} received · ${label}`}
                  {loaded.type !== "all" && ` · ${tabLabel}`}
                  {totals.otherCurrencyCount > 0 && ` · ${totals.otherCurrencyCount} in other currencies not totalled`}
                </span>
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" aria-expanded={filtersOpen} aria-controls="search-filters" onClick={() => setFiltersOpen((o) => !o)}>
                {filtersOpen ? "Hide filters" : "Filters"}
              </Button>
              <Link
                href={clearSearchHref}
                replace
                className="inline-flex min-h-[44px] items-center px-1 text-sm font-semibold underline underline-offset-4 md:min-h-0"
              >
                Clear search
              </Link>
            </div>
          </div>
          {searchForm}
        </Card>
      )}

      {upcoming && !searching && (
        <div className="mb-6">
          <UpcomingSection
            view={upcoming}
            accounts={context.accounts}
            cardAccounts={context.cardAccounts}
            categories={context.categories}
            today={today}
            currency={currency}
            type={loaded.type === "all" ? null : loaded.type}
          />
        </div>
      )}

      <div id="search-filters" hidden={searching && !filtersOpen}>
        <nav aria-label="Type" className="mb-4">
          <ul className="grid grid-cols-5 gap-1 rounded-xl border border-line bg-surface p-1 md:inline-flex">
            {TYPE_TABS.map((t) => {
              const active = t.value === f.type
              return (
                <li key={t.value}>
                  <Link
                    href={href({ type: t.value })}
                    replace
                    scroll={false}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-[44px] items-center justify-center rounded-lg px-1 text-xs md:text-sm md:min-w-24 md:px-4 font-semibold outline-none focus-visible:outline-2 focus-visible:outline-ring md:h-11",
                      active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-ink"
                    )}
                  >
                    {t.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <Card className="mb-6 grid gap-4">
          {!searching && searchForm}

          <div className="grid items-start gap-4 md:grid-cols-3">
            <SelectField name="period" label="Date" value={f.period} onChange={(e) => go({ period: e.target.value as Filters["period"] })}>
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </SelectField>
            <SelectField name="category" label="Category" value={f.category} onChange={(e) => go({ category: e.target.value })}>
              <option value="">All categories</option>
              {(["expense", "income"] as const).map((kind) => (
                <optgroup key={kind} label={kind === "expense" ? "Expense categories" : "Income sources"}>
                  {context.categories
                    .filter((c) => c.kind === kind)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.archived ? " (archived)" : ""}
                      </option>
                    ))}
                </optgroup>
              ))}
            </SelectField>
            <SelectField name="account" label="Account" value={f.account} onChange={(e) => go({ account: e.target.value })}>
              <option value="">All accounts</option>
              {context.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                  {a.archived ? " (archived)" : ""}
                </option>
              ))}
            </SelectField>
          </div>

          {f.period === "custom" && (
            <div className="grid gap-4 md:grid-cols-3">
              <TextField name="from" type="date" label="From" max={today} value={f.from} onChange={(e) => e.target.value && go({ from: e.target.value })} />
              <TextField name="to" type="date" label="To" max={today} value={f.to} onChange={(e) => e.target.value && go({ to: e.target.value })} />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex min-h-[44px] items-center gap-2.5 text-sm md:min-h-11">
              <input
                type="checkbox"
                checked={f.showVoided}
                onChange={(e) => go({ showVoided: e.target.checked })}
                className="size-4.5 accent-(--color-primary)"
              />
              Show voided entries
            </label>
            {hasActiveFilters(f) && (
              <Link href={clearHref} replace scroll={false} className="text-sm font-semibold underline underline-offset-4">
                Clear filters
              </Link>
            )}
          </div>
        </Card>
      </div>

      <div aria-busy={navigating} className={cn("transition-opacity motion-reduce:transition-none", navigating && "opacity-60")}>
        {/* A search shows its totals in the results header instead (12a-4). */}
        {!searching && (
          <>
            <section aria-label="Totals for these filters" className="mb-2 grid gap-4 md:grid-cols-2 lg:grid-cols-3 md:[&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
              <StatCard
                label={`Income · ${label}`}
                value={money(totals.incomeMinor, currency)}
                footer={
                  incomeTrend === null ? (
                    `${totals.incomeCount} ${totals.incomeCount === 1 ? "entry" : "entries"}`
                  ) : (
                    <span className={incomeTrend >= 0 ? "text-success" : "text-danger"}>
                      {formatPercentFromBasisPoints(incomeTrend, { signed: true })} from the month before
                    </span>
                  )
                }
              />
              <StatCard
                label={`Expenses · ${label}`}
                value={money(totals.expenseMinor, currency)}
                footer={
                  totals.refundCount > 0
                    ? `${totals.expenseCount} ${totals.expenseCount === 1 ? "expense" : "expenses"}, less ${money(totals.refundMinor, currency)} in ${totals.refundCount === 1 ? "1 refund" : `${totals.refundCount} refunds`}`
                    : `${totals.expenseCount} ${totals.expenseCount === 1 ? "expense" : "expenses"}`
                }
              />
              <StatCard
                label="Net savings"
                value={money(totals.netMinor, currency)}
                footer={
                  savingsRate === null ? (
                    "No income in this period"
                  ) : totals.netMinor < 0 ? (
                    <span className="text-danger">Spent {money(-totals.netMinor, currency)} more than came in</span>
                  ) : (
                    <span className="text-success">{formatPercentFromBasisPoints(savingsRate)} savings rate</span>
                  )
                }
              />
            </section>
            <p className="mb-6 text-xs text-muted-foreground">
              {rangeText(range)}. Transfers between your accounts ({totals.transferCount}) aren&apos;t income or expenses. Voided entries never count.
              {totals.otherCurrencyCount > 0 && ` ${totals.otherCurrencyCount} entries in other currencies are listed but not totalled.`}
            </p>
          </>
        )}

        <Card className="px-0 md:px-0">
          {!searching && (
            <div className="flex flex-wrap items-end justify-between gap-2 px-5 md:px-6">
              <div>
                <CardTitle>{loaded.type === "all" ? "Everything" : tabLabel}</CardTitle>
                <CardDescription className="mt-1">
                  {label}
                  {exactCount !== null && ` · ${exactCount} ${exactCount === 1 ? "entry" : "entries"}`}
                </CardDescription>
              </div>
            </div>
          )}

          {rows.length === 0 ? (
            <div className="grid justify-items-center gap-3 px-5 py-12 text-center md:px-6">
              {!context.hasEntries ? (
                <>
                  <p className="font-heading text-xl font-semibold">Nothing recorded yet</p>
                  <p className="max-w-md text-sm text-muted-foreground">
                    {context.accounts.some((a) => !a.archived)
                      ? "Add what you spend and receive. Transfers between your own accounts go here too, without counting as income or expenses."
                      : "Add an account on the Income page first, then record what you spend and receive here."}
                  </p>
                  <div className="mt-2 flex flex-wrap justify-center gap-3">
                    {context.accounts.some((a) => !a.archived) ? (
                      <>
                        {addLink("expense", "Add expense")}
                        {addLink("income", "Add income", "secondary")}
                      </>
                    ) : (
                      <Link href="/income" className={cn(buttonVariants({ size: "lg" }))}>
                        Go to Income
                      </Link>
                    )}
                  </div>
                </>
              ) : searching ? (
                <>
                  <p className="font-heading text-xl font-semibold break-words">No transactions match “{loaded.q}”</p>
                  <p className="max-w-md text-sm text-muted-foreground">Search looks in notes, category and account names, and exact amounts.</p>
                  <Link href={clearSearchHref} replace className={cn(buttonVariants({ variant: "secondary" }))}>
                    Clear search
                  </Link>
                </>
              ) : (
                <>
                  <p className="font-heading text-xl font-semibold">Nothing matches these filters</p>
                  <p className="max-w-md text-sm text-muted-foreground">Try another period or clear the filters.</p>
                  <Link href={clearHref} replace scroll={false} className={cn(buttonVariants({ variant: "secondary" }))}>
                    Clear filters
                  </Link>
                </>
              )}
            </div>
          ) : (
            <div className={searching ? undefined : "mt-4"}>
              {groups.map((g) => (
                <section key={g.date} aria-labelledby={`day-${g.date}`}>
                  <h3 id={`day-${g.date}`} className="border-y border-line bg-canvas px-5 py-2 text-xs font-semibold tracking-(--fc-tracking-eyebrow) text-muted-foreground uppercase md:px-6">
                    {dayHeading(g.date, today)}
                  </h3>
                  <ul>
                    {g.rows.map((entry) => (
                      <Row
                        key={entry.id}
                        entry={entry}
                        lookup={lookup}
                        onEdit={() => setEditing(entry)}
                        onVoid={() => setVoiding(entry)}
                        onHistory={() => setHistoryOf(entry)}
                        onRefund={() => setRefunding(entry)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 pt-4 md:px-6">
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  Showing {rows.length}
                  {exactCount !== null && ` of ${exactCount}`}
                </p>
                {pages.nextCursor && (
                  <Button variant="secondary" onClick={loadMore} disabled={loadingMore} aria-busy={loadingMore}>
                    {loadingMore ? "Loading…" : "Show more"}
                  </Button>
                )}
              </div>
              {moreError && (
                <div className="px-5 pt-3 md:px-6">
                  <FormMessage tone="error">We couldn&apos;t load more entries. Check your connection and try again.</FormMessage>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Add (opened by the topbar's ?add= link, so the topbar button is a real link) */}
      <AddEntryDialog
        type={addType}
        {...formProps}
        lastExpenseAccountId={context.lastExpenseAccountId}
        onTypeChange={setAddType}
        onClose={closeAdd}
      />
      <EditEntryDialog
        entry={editing}
        {...formProps}
        onClose={() => {
          setEditing(null)
          closeDeepLink()
        }}
      />
      <VoidEntryDialog entry={voiding} lookup={lookup} onClose={() => setVoiding(null)} />
      <RefundEntryDialog purchase={refunding} {...formProps} onClose={() => setRefunding(null)} />
      <HistoryDialog
        entry={historyOf}
        lookup={lookup}
        onClose={() => {
          setHistoryOf(null)
          closeDeepLink()
        }}
      />
    </>
  )
}

function Row({
  entry,
  lookup,
  onEdit,
  onVoid,
  onHistory,
  onRefund,
}: {
  entry: LedgerItem
  lookup: Lookup
  onEdit: () => void
  onVoid: () => void
  onHistory: () => void
  onRefund: () => void
}) {
  const title = entryTitle(entry, lookup)
  // Lending, money back and "won't get it back" change only from Money lent (FC068 elsewhere);
  // buys and sells only from Investments (FC082, 14.8b).
  const invested = !entry.voided && isInvestmentEntry(entry, lookup)
  const lent = invested || (!entry.voided && isLentEntry(entry, lookup))
  const owner = invested ? { href: "/investments", label: "Investments" } : { href: MONEY_LENT_HREF, label: "Money lent" }
  // The list only has current versions; a voided one can't change any more.
  const canChange = !entry.voided && !lent
  // A live purchase can be refunded (the database refuses entries that can't take one).
  const canRefund = canChange && entry.type === "expense"
  const edited = Boolean(entry.replacesId)
  return (
    <li className={cn("flex items-center gap-3 border-b border-line px-5 py-3 last:border-b-0 md:gap-4 md:px-6", entry.voided && "bg-canvas/60")}>
      <EntryIcon entry={entry} lookup={lookup} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
          <span className={cn("truncate", entry.voided && "text-muted-foreground")}>{title}</span>
          {edited && <Badge tone="info">Edited</Badge>}
          {entry.voided && <Badge tone="negative">Voided</Badge>}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {entryKindLabel(entry, lookup)}
          <span className="md:hidden"> · {accountChipText(entry, lookup)}</span>
          {entry.voided && entry.voidReason && <> · Reason: {entry.voidReason}</>}
        </p>
      </div>
      <Badge tone="neutral" className="hidden max-w-56 truncate md:inline-flex">
        {accountChipText(entry, lookup)}
      </Badge>
      <p
        data-testid="entry-amount"
        className={cn(
          "shrink-0 text-right text-sm font-semibold whitespace-nowrap tabular-nums",
          entry.voided ? "text-muted-foreground line-through" : entry.type === "income" || entry.type === "refund" ? "text-success" : "text-ink"
        )}
      >
        {signedAmount(entry)}
        {entry.voided && <span className="sr-only"> (voided, not counted)</span>}
      </p>
      {/* Four fixed slots (Edit, Void, Refund, History) so the actions line up across rows and an
          edited purchase's four buttons never spill over the amount. */}
      <div className="hidden w-[17rem] shrink-0 grid-cols-[3.25rem_3.5rem_4.5rem_4.75rem] items-center gap-1 lg:grid">
        {lent && (
          <Link href={owner.href} aria-label={`Change ${title} in ${owner.label}`} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "col-span-3 justify-self-start")}>
            Change in {owner.label}
          </Link>
        )}
        {lent ? null : canChange ? (
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${title}`}>
            Edit
          </Button>
        ) : (
          <span />
        )}
        {lent ? null : canChange ? (
          <Button variant="ghost" size="sm" onClick={onVoid} aria-label={`Void ${title}`}>
            Void
          </Button>
        ) : (
          <span />
        )}
        {lent ? null : canRefund ? (
          <Button variant="ghost" size="sm" onClick={onRefund} aria-label={`Refund ${title}`}>
            Refund
          </Button>
        ) : (
          <span />
        )}
        {edited ? (
          <Button variant="ghost" size="sm" onClick={onHistory} aria-label={`History of ${title}`}>
            History
          </Button>
        ) : (
          <span />
        )}
      </div>
      {(canChange || edited || lent) && (
        <Menu.Root>
          <Menu.Trigger
            aria-label={`More actions for ${title}`}
            className="flex size-[44px] shrink-0 items-center justify-center rounded-lg text-ink outline-none hover:bg-canvas focus-visible:outline-2 focus-visible:outline-ring lg:hidden md:size-11"
          >
            <Ellipsis aria-hidden="true" className="size-5" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={4} className="z-50">
              <Menu.Popup className="min-w-36 rounded-xl border border-line bg-surface p-1 text-sm text-ink shadow-(--shadow-raised) outline-none">
                {canChange && (
                  <>
                    <MenuItem onClick={onEdit}>Edit</MenuItem>
                    <MenuItem onClick={onVoid}>Void</MenuItem>
                  </>
                )}
                {lent && (
                  <Menu.LinkItem
                    render={<Link href={owner.href} />}
                    className="flex h-10 cursor-default items-center rounded-lg px-3 outline-none data-highlighted:bg-canvas"
                  >
                    Change in {owner.label}
                  </Menu.LinkItem>
                )}
                {canRefund && <MenuItem onClick={onRefund}>Refund this</MenuItem>}
                {edited && <MenuItem onClick={onHistory}>History</MenuItem>}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
      {!(canChange || edited || lent) && <span aria-hidden="true" className="size-[44px] shrink-0 lg:hidden md:size-11" />}
    </li>
  )
}

function MenuItem({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Menu.Item onClick={onClick} className="flex h-10 cursor-default items-center rounded-lg px-3 outline-none data-highlighted:bg-canvas">
      {children}
    </Menu.Item>
  )
}

export function TransactionsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading transactions">
      <PageHeader {...TRANSACTIONS_HEADER} />
      <div className="mb-4 h-13 w-full max-w-md rounded-xl bg-surface" />
      <Card className="mb-6 grid gap-4">
        <span className="h-11 rounded-lg bg-canvas" />
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-16 rounded-lg bg-canvas" />
          ))}
        </div>
      </Card>
      <div className="mb-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Card key={i} className="grid gap-4">
            <span className="h-4 w-28 rounded bg-canvas" />
            <span className="h-9 w-40 rounded bg-canvas" />
            <span className="h-4 w-32 rounded bg-canvas" />
          </Card>
        ))}
      </div>
      <Card className="grid gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <span className="size-11 rounded-xl bg-canvas" />
            <span className="grid flex-1 gap-2">
              <span className="h-4 w-40 rounded bg-canvas" />
              <span className="h-3 w-28 rounded bg-canvas" />
            </span>
            <span className="h-4 w-20 rounded bg-canvas" />
          </div>
        ))}
      </Card>
    </div>
  )
}
