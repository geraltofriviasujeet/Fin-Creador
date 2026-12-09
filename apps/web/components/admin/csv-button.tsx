"use client"

import { buttonVariants } from "@/components/ui/button-variants"
import { type CsvCell, toCsv } from "@/lib/admin/csv"

/** Downloads one admin table as CSV, made in the browser from the numbers already on the page. */
export function CsvButton({ filename, head, rows, label }: { filename: string; head: string[]; rows: CsvCell[][]; label: string }) {
  function download() {
    const url = URL.createObjectURL(new Blob([toCsv(head, rows)], { type: "text/csv;charset=utf-8" }))
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <button type="button" onClick={download} aria-label={`Download ${label} as CSV`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
      CSV
    </button>
  )
}
