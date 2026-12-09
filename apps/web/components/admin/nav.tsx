"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { cn } from "cn"
import { pickRange, rangeHref } from "@/lib/admin/range"

// The admin sidebar (15a-2): three groups. On a wide screen a column on the left; on a phone a
// row that scrolls sideways above the page. The chosen date range follows the admin between pages.

export const ADMIN_GROUPS = [
  {
    label: "Product",
    links: [
      { href: "/admin", label: "Overview" },
      { href: "/admin/users", label: "Users & retention" },
      { href: "/admin/engagement", label: "Engagement & features" },
      { href: "/admin/feedback", label: "Feedback" },
      { href: "/admin/roma", label: "Roma" },
    ],
  },
  {
    label: "Health",
    links: [
      { href: "/admin/errors", label: "Errors" },
      { href: "/admin/crashes", label: "Crashes" },
      { href: "/admin/performance", label: "Performance" },
      { href: "/admin/infrastructure", label: "Infrastructure" },
    ],
  },
  {
    label: "Growth",
    links: [
      { href: "/admin/downloads", label: "Downloads" },
      { href: "/admin/marketing", label: "Marketing" },
      { href: "/admin/acquisition", label: "Acquisition" },
    ],
  },
] as const

export function AdminNav() {
  const pathname = usePathname()
  const range = pickRange(useSearchParams().get("range"))
  return (
    <nav aria-label="Admin" className="-mx-1 flex gap-4 overflow-x-auto md:mx-0 md:grid md:content-start md:gap-4 md:overflow-visible">
      {ADMIN_GROUPS.map((g) => (
        <div key={g.label} className="flex shrink-0 items-center gap-1 md:grid md:gap-0.5">
          <p className="px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.label}</p>
          <ul className="flex gap-1 md:grid md:gap-0.5">
            {g.links.map((l) => {
              const current = pathname === l.href
              return (
                <li key={l.href}>
                  <Link
                    href={rangeHref(l.href, range)}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex h-[44px] items-center rounded-lg px-2 text-sm whitespace-nowrap outline-none focus-visible:outline-2 focus-visible:outline-ring md:h-[32px]",
                      current ? "bg-brand-deep font-semibold text-nav-text" : "text-ink hover:bg-canvas"
                    )}
                  >
                    {l.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
