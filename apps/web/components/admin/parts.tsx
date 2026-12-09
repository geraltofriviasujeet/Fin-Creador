import type * as React from "react"
import Link from "next/link"
import { cn } from "cn"
import { Card } from "@/components/ui/card"
import { CsvButton } from "@/components/admin/csv-button"
import type { CsvCell } from "@/lib/admin/csv"
import { type AdminRange, RANGES, rangeHref } from "@/lib/admin/range"

// Building blocks for /admin (15a, compact analytics look from 15a-2): the page header with the
// date range, number tiles, section cards, small bar charts, tables with CSV download, and the
// loading / error / not-tracked states. Charts only draw; a hidden table says the same, and
// colour is never the only way to tell series apart (legend with names, values in tooltips).
// A count of people that came back null is a group of 1 to 4: shown as "<5".

const NUMBER = new Intl.NumberFormat("en-IN")
export const n = (value: number) => NUMBER.format(value)
/** People: null is 1 to 4. */
export const ppl = (value: number | null) => (value === null ? "<5" : NUMBER.format(value))
/** A percentage of people: null when the group is under 5 (or empty). */
export const pc = (value: number | null) => (value === null ? "—" : `${value}%`)
/** For CSV: "<5" stays "<5", a percentage stays a number. */
export const csvPpl = (value: number | null): CsvCell => (value === null ? "<5" : value)

export const PLATFORM: Record<string, string> = { web: "Web", android: "Android", ios: "iOS", unknown: "Not known" }
export const platformName = (p: string) => PLATFORM[p] ?? p

const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })
/** "9 Dec" for a yyyy-mm-dd day. */
export const dayLabel = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`))

const WHEN = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
export const when = (iso: string) => WHEN.format(new Date(iso))

/** The page title, the range it covers and the 7 / 30 / 90-day switch (links, so no script is needed). */
export function PageHeader({
  title,
  path,
  range,
  from,
  today,
  keep,
}: {
  title: string
  path: string
  range?: AdminRange
  from?: string
  today?: string
  keep?: Record<string, string | null>
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="grid gap-0.5">
        <h1 className="text-2xl font-semibold tracking-(--fc-tracking-heading)">{title}</h1>
        {from && today && (
          <p className="text-xs text-muted-foreground">
            {dayLabel(from)} – {dayLabel(today)}, your days, today included
          </p>
        )}
      </div>
      {range && (
        <nav aria-label="Date range" className="inline-flex rounded-lg border border-line bg-surface p-0.5">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={rangeHref(path, r, keep)}
              aria-current={r === range ? "true" : undefined}
              className={cn(
                "inline-flex h-[44px] items-center rounded-md px-3 text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:outline-ring md:h-[30px]",
                r === range ? "bg-brand-deep text-nav-text" : "text-ink hover:bg-canvas"
              )}
            >
              {r} days
            </Link>
          ))}
        </nav>
      )}
    </div>
  )
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="grid content-start gap-0.5 rounded-xl border border-line bg-surface px-3 py-2">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="font-heading text-xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function Stats({ children, label, className }: { children: React.ReactNode; label: string; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("grid grid-cols-2 gap-2 md:grid-cols-4", className)}>
      {children}
    </div>
  )
}

export function Section({
  id,
  title,
  description,
  children,
  className,
  actions,
}: {
  id: string
  title: string
  description?: string
  children: React.ReactNode
  className?: string
  actions?: React.ReactNode
}) {
  return (
    <Card aria-labelledby={id} className={cn("grid content-start gap-3 p-3 md:p-4", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <h2 id={id} className="font-heading text-base font-semibold">
            {title}
          </h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </Card>
  )
}

/** One bar per day, oldest first. A null day is a group of 1 to 4 people: a short striped bar, "<5". */
export function DayBars({ label, days }: { label: string; days: { day: string; count: number | null }[] }) {
  const peak = Math.max(0, ...days.map((d) => d.count ?? 0))
  const max = Math.max(5, peak)
  const first = days[0]
  const last = days[days.length - 1]
  return (
    <figure className="grid gap-1">
      <div aria-hidden="true" className="flex h-24 items-end gap-px border-b border-line">
        {days.map((d) => (
          <span
            key={d.day}
            title={`${dayLabel(d.day)}: ${ppl(d.count)}`}
            className={cn(
              "flex-1 rounded-t-sm",
              d.count === null ? "bg-[repeating-linear-gradient(135deg,var(--color-brand-deep)_0_2px,transparent_2px_5px)]" : d.count > 0 ? "bg-brand-deep" : "bg-line"
            )}
            style={{ height: d.count === null ? `${(4 / max) * 100}%` : d.count > 0 ? `${Math.max(4, (d.count / max) * 100)}%` : "2px" }}
          />
        ))}
      </div>
      {first && last && (
        <div aria-hidden="true" className="flex justify-between text-xs text-muted-foreground">
          <span>{dayLabel(first.day)}</span>
          <span>Highest {n(peak)}</span>
          <span>{dayLabel(last.day)}</span>
        </div>
      )}
      <figcaption className="sr-only">{label}</figcaption>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Count</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{dayLabel(d.day)}</td>
              <td>{ppl(d.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

/** Series colours for stacked bars, in a fixed order (the Income chart's series). */
const STACK = ["bg-brand-deep", "bg-chart", "bg-chart-teal", "bg-chart-amber"] as const

/** Stacked bars per day (counts of events), with a named legend; oldest first. */
export function StackedDayBars<K extends string>({
  label,
  series,
  days,
}: {
  label: string
  series: readonly { key: K; label: string }[]
  days: ({ day: string } & Record<K, number>)[]
}) {
  const totals = days.map((d) => series.reduce((s, x) => s + d[x.key], 0))
  const max = Math.max(1, ...totals)
  const first = days[0]
  const last = days[days.length - 1]
  return (
    <figure className="grid gap-1">
      <ul aria-hidden="true" className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {series.map((s, i) => (
          <li key={s.key} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-sm", STACK[i % STACK.length])} />
            {s.label}
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="flex h-24 items-end gap-px border-b border-line">
        {days.map((d, di) => (
          <span
            key={d.day}
            title={`${dayLabel(d.day)}: ${series.map((s) => `${s.label} ${n(d[s.key])}`).join(", ")}`}
            className="flex h-full flex-1 flex-col-reverse"
          >
            {(totals[di] ?? 0) === 0 ? (
              <span className="h-[2px] bg-line" />
            ) : (
              series.map((s, i) =>
                d[s.key] > 0 ? (
                  <span
                    key={s.key}
                    className={cn("border-t border-surface first:rounded-none last:rounded-t-sm", STACK[i % STACK.length])}
                    style={{ height: `${(d[s.key] / max) * 100}%` }}
                  />
                ) : null
              )
            )}
          </span>
        ))}
      </div>
      {first && last && (
        <div aria-hidden="true" className="flex justify-between text-xs text-muted-foreground">
          <span>{dayLabel(first.day)}</span>
          <span>Highest {n(Math.max(0, ...totals))} a day</span>
          <span>{dayLabel(last.day)}</span>
        </div>
      )}
      <figcaption className="sr-only">{label}</figcaption>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            {series.map((s) => (
              <th key={s.key} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{dayLabel(d.day)}</td>
              {series.map((s) => (
                <td key={s.key}>{d[s.key]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

/** A 0–100 score over time: one point per item, oldest first, 2px line, markers with their value on hover. */
export function ScoreTrend({ label, points }: { label: string; points: { key: string; label: string; value: number }[] }) {
  const W = 600
  const H = 120
  const x = (i: number) => (points.length === 1 ? W / 2 : 8 + (i * (W - 16)) / (points.length - 1))
  const y = (v: number) => 4 + ((100 - v) / 100) * (H - 8)
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ")
  return (
    <figure className="grid gap-1">
      <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-1">
        <div aria-hidden="true" className="flex flex-col justify-between text-right text-xs text-muted-foreground">
          <span>100</span>
          <span>50</span>
          <span>0</span>
        </div>
        <svg aria-hidden="true" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-28 w-full overflow-visible">
          {[0, 50, 100].map((g) => (
            <line key={g} x1={0} x2={W} y1={y(g)} y2={y(g)} className="stroke-line" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          <path d={path} fill="none" className="stroke-brand-deep" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          {points.map((p, i) => (
            <circle key={p.key} cx={x(i)} cy={y(p.value)} r={4} className="fill-brand-deep stroke-surface" strokeWidth={2} vectorEffect="non-scaling-stroke">
              <title>{`${p.label}: ${p.value}%`}</title>
            </circle>
          ))}
        </svg>
      </div>
      <figcaption className="sr-only">{label}</figcaption>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">Run</th>
            <th scope="col">Score</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.key}>
              <td>{p.label}</td>
              <td>{p.value}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

/** A horizontal share bar (0–100) for a percentage; nothing when the share is hidden. */
export function ShareBar({ value, label }: { value: number | null; label: string }) {
  if (value === null) return null
  return (
    <span
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="block h-1.5 w-full min-w-16 overflow-hidden rounded-full bg-canvas"
    >
      <span className="block h-full rounded-full bg-brand-deep" style={{ width: `${value}%` }} />
    </span>
  )
}

export function LoadError({ what }: { what: string }) {
  return (
    <Card role="alert" className="text-sm">
      We couldn’t load {what}. Refresh the page to try again.
    </Card>
  )
}

export function Skeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="grid gap-3">
      <span className="sr-only">Loading…</span>
      <div className="h-20 animate-pulse rounded-2xl bg-canvas motion-reduce:animate-none" />
      <div className="h-48 animate-pulse rounded-2xl bg-canvas motion-reduce:animate-none" />
    </div>
  )
}

/** A metric the app doesn't record yet; `proposal` is the smallest privacy-safe signal that would. */
export function NotTracked({ proposal }: { proposal: string }) {
  return (
    <p className="rounded-lg border border-dashed border-line px-2.5 py-2 text-xs text-muted-foreground">
      <span className="font-semibold text-ink">Not tracked yet.</span> {proposal}
    </p>
  )
}

/** A compact table; with `csv`, a CSV download of the same rows. */
export function MiniTable({
  label,
  head,
  rows,
  csv,
}: {
  label: string
  head: string[]
  rows: React.ReactNode[][]
  /** `head` when the file's columns differ from the table's. */
  csv?: { filename: string; rows: CsvCell[][]; head?: string[] }
}) {
  return (
    <div className="grid gap-1.5">
      {csv && (
        <div className="flex justify-end">
          <CsvButton filename={csv.filename} head={csv.head ?? head} rows={csv.rows} label={label} />
        </div>
      )}
      <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto outline-none focus-visible:outline-2 focus-visible:outline-ring">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted-foreground">
              {head.map((h, i) => (
                <th key={h} scope="col" className={cn("py-1.5 pr-3 font-semibold", i > 0 && "text-right")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri} className="border-b border-line last:border-0">
                {r.map((c, ci) => (
                  <td key={ci} className={cn("py-1 pr-3", ci > 0 && "text-right tabular-nums")}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** The empty state of a page whose data arrives with a later sprint. */
export function ConnectLater({ sprint, what, sources }: { sprint: "15b" | "15c"; what: string; sources: string }) {
  return (
    <Card className="grid justify-items-start gap-2 p-6">
      <p className="font-heading text-base font-semibold">Connect in {sprint}</p>
      <p className="max-w-prose text-sm text-muted-foreground">
        {what} needs {sources}. It is connected in Sprint {sprint}; until then this page has no data.
      </p>
    </Card>
  )
}
