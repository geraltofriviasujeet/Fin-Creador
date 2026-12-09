import type { Metadata } from "next"
import type * as React from "react"
import { Suspense } from "react"
import Link from "next/link"
import { AdminNav } from "@/components/admin/nav"
import { LoadError, Skeleton } from "@/components/admin/parts"
import { Reauth } from "@/components/admin/reauth-step"
import { adminGate } from "@/lib/admin/data"

// The admin Command Centre (Sprint 15a, web only), linked from nowhere in the app. proxy.ts
// answers 404 to anyone who isn't an admin; this layout checks again on the server (admin_gate)
// and every page's data comes from admin functions that check a third time. Nothing renders,
// not even the navigation, until the check passes.

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin" },
  robots: { index: false, follow: false },
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="min-h-dvh bg-canvas">
      <div className="mx-auto grid max-w-[90rem] gap-4 px-3 py-4 md:px-5">
        <Suspense fallback={<Skeleton />}>
          <AdminGate>{children}</AdminGate>
        </Suspense>
      </div>
    </div>
  )
}

async function AdminGate({ children }: { children: React.ReactNode }) {
  const gate = await adminGate()
  if (gate === "error") return <LoadError what="the admin area" />
  if (gate === "reauth") return <Reauth />
  return (
    <>
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line pb-3">
        <p className="font-heading text-lg font-semibold">Command Centre</p>
        <Link href="/" className="text-sm text-muted-foreground underline underline-offset-4 hover:no-underline">
          Back to the app
        </Link>
      </header>
      <div className="grid gap-4 md:grid-cols-[13rem_minmax(0,1fr)]">
        <aside className="md:sticky md:top-4 md:self-start">
          {/* useSearchParams: the nav renders on the client after the page's search params. */}
          <Suspense fallback={null}>
            <AdminNav />
          </Suspense>
        </aside>
        <main className="grid content-start gap-4">{children}</main>
      </div>
    </>
  )
}
