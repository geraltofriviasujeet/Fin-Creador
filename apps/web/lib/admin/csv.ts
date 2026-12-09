// CSV for the admin tables' "Download CSV" (15a-2). RFC 4180 quoting, CRLF line ends, and a
// leading apostrophe on a cell that starts with = + - @ (or a tab / carriage return), so a
// spreadsheet never runs it as a formula. Negative numbers are numbers, not text, and are kept.

export type CsvCell = string | number | null

const FORMULA = /^[=+\-@\t\r]/

function cell(value: CsvCell): string {
  if (value === null) return ""
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : ""
  const safe = FORMULA.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function toCsv(head: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n"
}

/** "admin-users-signups-30d.csv": letters, digits and dashes only. */
export function csvFilename(...parts: (string | number)[]): string {
  return `${parts.map((p) => String(p).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).filter(Boolean).join("-")}.csv`
}
