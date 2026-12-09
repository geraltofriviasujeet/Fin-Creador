import type * as React from "react"
import { cn } from "cn"
import { Card, CardTitle } from "@/components/ui/card"

// Small building blocks for /admin (15a): number tiles, a section card, a 30-day bar chart and
// the loading / error states. Numbers first; the chart only draws, a hidden table says the same.

const NUMBER = new Intl.NumberFormat("en-IN")
export const n = (value: number) => NUMBER.format(value)

const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })
/** "9 Dec" for a yyyy-mm-dd day. */
export const dayLabel = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`))

const WHEN = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })
export const when = (iso: string) => WHEN.format(new Date(iso))

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="grid gap-0.5 rounded-xl border border-line bg-surface px-3 py-2.5">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="font-heading text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function Stats({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {children}
    </div>
  )
}

export function Section({ id, title, description, children, className }: { id: string; title: string; description?: string; children: React.ReactNode; className?: string }) {
  return (
    <Card aria-labelledby={id} className={cn("grid gap-3", className)}>
      <div className="grid gap-0.5">
        <CardTitle id={id} className="text-lg">
          {title}
        </CardTitle>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </Card>
  )
}

/** One bar per day, oldest first. */
export function DayBars({ label, days }: { label: string; days: { day: string; count: number }[] }) {
  const peak = Math.max(0, ...days.map((d) => d.count))
  const max = Math.max(1, peak)
  const first = days[0]
  const last = days[days.length - 1]
  return (
    <figure className="grid gap-1">
      <div aria-hidden="true" className="flex h-28 items-end gap-[2px] border-b border-line">
        {days.map((d) => (
          <span
            key={d.day}
            title={`${dayLabel(d.day)}: ${n(d.count)}`}
            className={cn("flex-1 rounded-t-sm", d.count > 0 ? "bg-brand-deep" : "bg-line")}
            style={{ height: d.count > 0 ? `${Math.max(4, (d.count / max) * 100)}%` : "2px" }}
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
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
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
      <div className="h-24 animate-pulse rounded-2xl bg-canvas motion-reduce:animate-none" />
      <div className="h-48 animate-pulse rounded-2xl bg-canvas motion-reduce:animate-none" />
    </div>
  )
}

/** A simple compact table. */
export function MiniTable({ label, head, rows }: { label: string; head: string[]; rows: React.ReactNode[][] }) {
  return (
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
                <td key={ci} className={cn("py-1.5 pr-3", ci > 0 && "text-right tabular-nums")}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
