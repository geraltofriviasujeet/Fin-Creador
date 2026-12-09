import type { Metadata } from "next"
import { ConnectLater, PageHeader } from "@/components/admin/parts"

export const metadata: Metadata = { title: "Marketing" }

export default function AdminMarketingPage() {
  return (
    <>
      <PageHeader title="Marketing" path="/admin/marketing" />
      <ConnectLater sprint="15c" what="Posts, reach and ad spend" sources="YouTube, Instagram and Postiz (LinkedIn, X) statistics" />
    </>
  )
}
