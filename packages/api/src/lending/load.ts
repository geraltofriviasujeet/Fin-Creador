import type { Tables } from "../database.types"
import type { UserClient } from "../income/client"

// Money lent (migration 20261129120000_money_lent.sql), read under RLS: lending_progress for
// each live lending, plus its live receipts and the names of the accounts involved. Figures come
// from the ledger entries; nothing is worked out here except the "Owed to you" total.

export type LendingStatus = "open" | "settled" | "written_off"

export type LentReceipt = {
  eventId: string
  accountId: string
  /** The bank, cash or other account it went into ("Account" if it can't be read). */
  accountName: string
  receivedOn: string
  amountMinor: number
}

export type Lending = {
  id: string
  /** The lending's own account (kind lent): its balance is owedMinor. Never a money account. */
  accountId: string
  person: string
  note: string | null
  currency: string
  lentMinor: number
  lentOn: string
  fromAccountId: string
  fromAccountName: string
  /** The expected return date, or null when none was given. */
  expectedOn: string | null
  receivedMinor: number
  /** Live "won't get it back": its amount, date and event (for the undo), else 0 / null. */
  writtenOffMinor: number
  writtenOffOn: string | null
  writeOffEventId: string | null
  /** lent − received − written off; equals the lent account's balance. */
  owedMinor: number
  status: LendingStatus
  /** Oldest first. */
  receipts: LentReceipt[]
}

export type LendingsData = {
  /** Open first (by expected return date, none last), then settled and written off, newest first. */
  lendings: Lending[]
  /** What is still owed to you, in `currency` (net worth's "Owed to you"). */
  owedToYouMinor: number
  currency: string
}

export type LendingsLoad = { ok: true; data: LendingsData } | { ok: false; reason: "unavailable" }

const STATUSES: readonly string[] = ["open", "settled", "written_off"]

function order(a: Lending, b: Lending): number {
  const openA = a.status === "open" ? 0 : 1
  const openB = b.status === "open" ? 0 : 1
  if (openA !== openB) return openA - openB
  if (openA === 0) {
    const ea = a.expectedOn ?? "9999-12-31"
    const eb = b.expectedOn ?? "9999-12-31"
    if (ea !== eb) return ea < eb ? -1 : 1
  }
  return a.lentOn === b.lentOn ? a.person.localeCompare(b.person) : a.lentOn < b.lentOn ? 1 : -1
}

/** The rows money lent is built from: one read each (or home_summary's arrays). */
export type LendingRows = {
  currency: string
  progress: Tables<"lending_progress">[]
  /** Live events only. */
  events: Pick<Tables<"lending_events">, "id" | "lending_id" | "kind" | "transaction_id">[]
  /** At least the events' entries. */
  txs: Pick<Tables<"transactions">, "id" | "amount_minor" | "occurred_on" | "counter_account_id">[]
  /** Account names (archived ones too): at least the from and received-into accounts. */
  names: Pick<Tables<"accounts">, "id" | "name">[]
}

export async function fetchLendingRows(supabase: UserClient): Promise<LendingRows | null> {
  // RLS returns only the signed-in person's profile; no separate auth call (one less request
  // in flight on every Loans, Overview and bell load).
  const [profile, progress, events] = await Promise.all([
    supabase.from("profiles").select("currency").maybeSingle(),
    supabase.from("lending_progress").select("*"),
    supabase.from("lending_events").select("id, lending_id, kind, transaction_id").is("voided_at", null),
  ])
  if (profile.error || !profile.data || progress.error || events.error) return null

  const txIds = events.data.map((e) => e.transaction_id)
  const txs = txIds.length
    ? await supabase.from("transactions").select("id, amount_minor, occurred_on, counter_account_id").in("id", txIds)
    : { data: [], error: null }
  if (txs.error) return null

  const accountIds = new Set<string>()
  for (const p of progress.data) if (p.from_account_id) accountIds.add(p.from_account_id)
  for (const t of txs.data) if (t.counter_account_id) accountIds.add(t.counter_account_id)
  const names = accountIds.size
    ? await supabase.from("accounts").select("id, name").in("id", [...accountIds])
    : { data: [], error: null }
  if (names.error) return null
  return { currency: profile.data.currency, progress: progress.data, events: events.data, txs: txs.data, names: names.data }
}

export async function loadLendings(supabase: UserClient): Promise<LendingsLoad> {
  const rows = await fetchLendingRows(supabase)
  return rows ? buildLendings(rows) : { ok: false, reason: "unavailable" }
}

export function buildLendings(rows: LendingRows): LendingsLoad {
  const txById = new Map(rows.txs.map((t) => [t.id, t]))
  const nameOf = new Map(rows.names.map((a) => [a.id, a.name]))

  const receiptsBy = new Map<string, LentReceipt[]>()
  const writeOffBy = new Map<string, string>()
  for (const e of rows.events) {
    if (e.kind === "written_off") {
      writeOffBy.set(e.lending_id, e.id)
      continue
    }
    const t = txById.get(e.transaction_id)
    if (!t || !t.counter_account_id) return { ok: false, reason: "unavailable" }
    const list = receiptsBy.get(e.lending_id) ?? []
    list.push({
      eventId: e.id,
      accountId: t.counter_account_id,
      accountName: nameOf.get(t.counter_account_id) ?? "Account",
      receivedOn: t.occurred_on,
      amountMinor: t.amount_minor,
    })
    receiptsBy.set(e.lending_id, list)
  }

  const lendings: Lending[] = []
  for (const p of rows.progress) {
    if (!p.lending_id || !p.account_id || !p.person || !p.currency || !p.lent_on || !p.from_account_id || p.status === null || !STATUSES.includes(p.status)) {
      return { ok: false, reason: "unavailable" }
    }
    const minor = [p.lent_minor, p.received_minor, p.written_off_minor, p.owed_minor]
    if (!minor.every((m) => m !== null && Number.isSafeInteger(m))) return { ok: false, reason: "unavailable" }
    lendings.push({
      id: p.lending_id,
      accountId: p.account_id,
      person: p.person,
      note: p.note,
      currency: p.currency,
      lentMinor: p.lent_minor ?? 0,
      lentOn: p.lent_on,
      fromAccountId: p.from_account_id,
      fromAccountName: nameOf.get(p.from_account_id) ?? "Account",
      expectedOn: p.expected_on,
      receivedMinor: p.received_minor ?? 0,
      writtenOffMinor: p.written_off_minor ?? 0,
      writtenOffOn: p.written_off_on,
      writeOffEventId: writeOffBy.get(p.lending_id) ?? null,
      owedMinor: p.owed_minor ?? 0,
      status: p.status as LendingStatus,
      receipts: (receiptsBy.get(p.lending_id) ?? []).sort((a, b) => (a.receivedOn < b.receivedOn ? -1 : a.receivedOn > b.receivedOn ? 1 : 0)),
    })
  }
  lendings.sort(order)

  const currency = rows.currency
  const owedToYouMinor = lendings.filter((l) => l.currency === currency).reduce((sum, l) => sum + l.owedMinor, 0)
  return { ok: true, data: { lendings, owedToYouMinor, currency } }
}
