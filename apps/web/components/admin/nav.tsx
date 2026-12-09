"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "cn"

const LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/feedback", label: "Feedback" },
  { href: "/admin/roma", label: "Roma" },
  { href: "/admin/errors", label: "Errors" },
] as const

export function AdminNav() {
  const pathname = usePathname()
  return (
    <nav aria-label="Admin" className="-mx-1 flex gap-1 overflow-x-auto">
      {LINKS.map((l) => {
        const current = pathname === l.href
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "inline-flex h-[44px] items-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap outline-none focus-visible:outline-2 focus-visible:outline-ring md:h-[36px]",
              current ? "bg-brand-deep text-nav-text" : "text-ink hover:bg-canvas"
            )}
          >
            {l.label}
          </Link>
        )
      })}
    </nav>
  )
}
