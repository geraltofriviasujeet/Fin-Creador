import type { Metadata } from "next"
import { ConnectLater, PageHeader } from "@/components/admin/parts"

export const metadata: Metadata = { title: "Infrastructure" }

export default function AdminInfrastructurePage() {
  return (
    <>
      <PageHeader title="Infrastructure" path="/admin/infrastructure" />
      <ConnectLater sprint="15b" what="Database, function and hosting health" sources="the Supabase and Vercel usage APIs" />
    </>
  )
}
