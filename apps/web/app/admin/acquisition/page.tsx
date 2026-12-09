import type { Metadata } from "next"
import { ConnectLater, PageHeader } from "@/components/admin/parts"

export const metadata: Metadata = { title: "Acquisition" }

export default function AdminAcquisitionPage() {
  return (
    <>
      <PageHeader title="Acquisition" path="/admin/acquisition" />
      <ConnectLater sprint="15c" what="Where people came from" sources="UTM and referral codes for influencers (sign-ups by method are under Users & retention)" />
    </>
  )
}
