import type { Metadata } from "next"
import { ConnectLater, PageHeader } from "@/components/admin/parts"

export const metadata: Metadata = { title: "Crashes" }

export default function AdminCrashesPage() {
  return (
    <>
      <PageHeader title="Crashes" path="/admin/crashes" />
      <ConnectLater sprint="15b" what="Crash rates and stack groups" sources="Sentry for the web and the phone apps" />
    </>
  )
}
