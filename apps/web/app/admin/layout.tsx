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
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-5 md:px-6">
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
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <p className="font-heading text-lg font-semibold">Command Centre</p>
          <Link href="/" className="text-sm text-muted-foreground underline underline-offset-4 hover:no-underline">
            Back to the app
          </Link>
        </div>
        <AdminNav />
      </header>
      <main className="grid gap-4">{children}</main>
    </>
  )
}
