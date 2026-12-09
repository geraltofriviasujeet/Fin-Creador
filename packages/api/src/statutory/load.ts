import type { DueStatus, StatutoryType } from "@fin-creador/domain"
import type { VehicleKind } from "@fin-creador/schemas"
import type { Database, Tables } from "../database.types"
import type { UserClient } from "../income/client"
import type { StatutoryData } from "./view"

// Loads statutory dues, their due items and payments for Loans & Liabilities, the bell and the
// Overview, as the signed-in user (RLS: only their rows).

type Row<T extends keyof Database["public"]["Tables"], K extends keyof Tables<T>> = Pick<Tables<T>, K>

/** The rows statutory dues are built from: one read each (or home_summary's arrays). */
export type StatutoryRows = {
  dues: Row<"statutory_dues", "id" | "due_type" | "description" | "vehicle_kind" | "issued_state" | "issued_city" | "currency" | "amount_minor" | "due_date" | "pay_from_account_id" | "archived_at" | "created_at">[]
  items: Row<"due_items", "id" | "statutory_due_id" | "due_date" | "amount_due_minor" | "status" | "planned_on" | "planned_account_id" | "pay_from_account_id">[]
  /** Payments that may be split into parts, voided ones too. */
  history: Row<"due_payments", "id" | "due_item_id" | "account_id" | "paid_on" | "principal_minor" | "interest_minor" | "voided_at">[]
  /** Account names (archived ones too): at least those the payments and items used. */
  names: Row<"accounts", "id" | "name">[]
}

export async function fetchStatutoryRows(supabase: UserClient): Promise<StatutoryRows | null> {
  const [dues, items, history] = await Promise.all([
    supabase
      .from("statutory_dues")
      .select("id, due_type, description, vehicle_kind, issued_state, issued_city, currency, amount_minor, due_date, pay_from_account_id, archived_at, created_at")
      .order("due_date"),
    supabase
      .from("due_items")
      .select("id, statutory_due_id, due_date, amount_due_minor, status, planned_on, planned_account_id, pay_from_account_id")
      .eq("kind", "statutory_due"),
    supabase.from("due_payments").select("id, due_item_id, account_id, paid_on, principal_minor, interest_minor, voided_at").eq("allows_parts", true),
  ])
  if (dues.error || items.error || history.error) return null
  const touched = touchedAccounts(history.data, items.data)
  const names = touched.length ? await supabase.from("accounts").select("id, name").in("id", touched) : { data: [], error: null }
  if (names.error) return null
  return { dues: dues.data, items: items.data, history: history.data, names: names.data ?? [] }
}

function touchedAccounts(history: StatutoryRows["history"], items: StatutoryRows["items"]): string[] {
  return [
    ...new Set([
      ...history.filter((p) => p.voided_at === null).map((p) => p.account_id),
      ...items.flatMap((i) => [i.planned_account_id, i.pay_from_account_id].filter((v): v is string => !!v)),
    ]),
  ]
}

export async function loadStatutoryData(supabase: UserClient): Promise<StatutoryData | null> {
  const rows = await fetchStatutoryRows(supabase)
  return rows && buildStatutoryData(rows)
}

export function buildStatutoryData(rows: StatutoryRows): StatutoryData {
  const { dues, items, history } = rows
  const payments = history.filter((p) => p.voided_at === null)
  const touched = new Set(touchedAccounts(history, items))
  const names = rows.names.filter((a) => touched.has(a.id))
  return {
    dues: dues.map((d) => ({
      id: d.id,
      dueType: d.due_type as StatutoryType,
      description: d.description,
      vehicleKind: d.vehicle_kind as VehicleKind | null,
      issuedState: d.issued_state,
      issuedCity: d.issued_city,
      currency: d.currency,
      amountMinor: d.amount_minor,
      dueDate: d.due_date,
      payFromAccountId: d.pay_from_account_id,
      archivedAt: d.archived_at,
      createdAt: d.created_at,
    })),
    items: items.flatMap((i) =>
      i.statutory_due_id
        ? [
            {
              id: i.id,
              statutoryDueId: i.statutory_due_id,
              dueDate: i.due_date,
              amountDueMinor: i.amount_due_minor,
              status: i.status as DueStatus,
              plannedOn: i.planned_on,
              plannedAccountId: i.planned_account_id,
              payFromAccountId: i.pay_from_account_id,
            },
          ]
        : [],
    ),
    payments: payments.map((p) => ({
      id: p.id,
      dueItemId: p.due_item_id,
      accountId: p.account_id,
      paidOn: p.paid_on,
      principalMinor: p.principal_minor,
      interestMinor: p.interest_minor,
    })),
    everPaidItemIds: [...new Set(history.map((p) => p.due_item_id))],
    accountNames: Object.fromEntries(names.map((a) => [a.id, a.name])),
  }
}
