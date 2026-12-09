import type { Metadata } from "next"
import { ConnectLater, PageHeader } from "@/components/admin/parts"

export const metadata: Metadata = { title: "Performance" }

export default function AdminPerformancePage() {
  return (
    <>
      <PageHeader title="Performance" path="/admin/performance" />
      <ConnectLater sprint="15b" what="Page and API speed" sources="Vercel Speed Insights and Sentry performance" />
    </>
  )
}
