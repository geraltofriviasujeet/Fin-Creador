import type { Metadata } from "next"
import { ConnectLater, PageHeader } from "@/components/admin/parts"

export const metadata: Metadata = { title: "Downloads" }

export default function AdminDownloadsPage() {
  return (
    <>
      <PageHeader title="Downloads" path="/admin/downloads" />
      <ConnectLater sprint="15b" what="Installs and store listing numbers" sources="the Google Play and App Store reporting APIs" />
    </>
  )
}
