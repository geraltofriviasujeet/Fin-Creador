import { describe, expect, it } from "vitest"
import type { UserClient } from "../income/client"
import { lendingErrorMessage } from "./errors"
import { loadLendings } from "./load"
import { editLending, lendMoney, loadLendContext, receiveLentMoney, voidLendingEvent, writeOffLending } from "./writers"

// Demo figures only. ₹1 = 100 paise.
const KEY = "a1000000-0000-4000-8000-000000000001"
const LENDING = "b1000000-0000-4000-8000-000000000001"

type Answer = { data: unknown; error: { code: string; message: string; details?: string } | null }
type Filter = [string, string, unknown]

/** Stand-in for the signed-in user's client: tables answer from `tables`, rpc calls are recorded. */
function fakeClient(tables: Record<string, unknown[]>, rpcAnswer: Answer = { data: { id: "new-id" }, error: null }) {
  const rpcs: { fn: string; args: Record<string, unknown> }[] = []
  const reads: { table: string; filters: Filter[] }[] = []
  const query = (table: string) => {
    const filters: Filter[] = []
    const rows = () => {
      let r = tables[table] ?? []
      for (const [op, col, value] of filters) {
        r = r.filter((row) => {
          const v = (row as Record<string, unknown>)[col]
          if (op === "eq") return v === value
          if (op === "in") return (value as unknown[]).includes(v)
          if (op === "is") return v === value || (value === null && v === undefined)
          return true
        })
      }
      return r
    }
    const builder = {
      select: () => builder,
      eq: (c: string, v: unknown) => (filters.push(["eq", c, v]), builder),
      in: (c: string, v: unknown) => (filters.push(["in", c, v]), builder),
      is: (c: string, v: unknown) => (filters.push(["is", c, v]), builder),
      order: () => builder,
      maybeSingle: async () => (reads.push({ table, filters }), { data: rows()[0] ?? null, error: null }),
      then: (resolve: (a: Answer) => unknown, reject: (e: unknown) => unknown) => {
        reads.push({ table, filters })
        return Promise.resolve({ data: rows(), error: null }).then(resolve, reject)
      },
    }
    return builder
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    from: query,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === "user_local_today") return { data: "2026-11-29", error: null }
      rpcs.push({ fn, args })
      return rpcAnswer
    },
  }
  return { client: client as unknown as UserClient, rpcs, reads }
}

const ACCOUNTS = [
  { id: "hdfc", kind: "bank", name: "HDFC Bank", currency: "INR", opening_balance_date: "2026-10-01", opening_balance_minor: 95_000_00, archived_at: null },
  { id: "cash", kind: "cash", name: "Cash in hand", currency: "INR", opening_balance_date: "2026-10-01", opening_balance_minor: 50_00, archived_at: null },
  // Rahul's lent account: never offered anywhere money accounts are.
  { id: "rahul-lent", kind: "lent", name: "Rahul", currency: "INR", opening_balance_date: "1970-01-01", opening_balance_minor: 0, archived_at: null },
]
const base = { profiles: [{ id: "user-1", currency: "INR" }], accounts: ACCOUNTS, account_balances: [] as unknown[] }

describe("loadLendContext", () => {
  it("offers only bank, cash and other accounts, never a lent account", async () => {
    const { client, reads } = fakeClient(base)
    const ctx = await loadLendContext(client)
    expect(ctx.ok && ctx.data.accounts.map((a) => a.id)).toEqual(["hdfc", "cash"])
    const accountsRead = reads.find((r) => r.table === "accounts")
    expect(accountsRead?.filters).toContainEqual(["in", "kind", ["bank", "cash", "other"]])
  })
})

describe("lendMoney", () => {
  it("sends Rahul's ₹5,000 from HDFC with the request key", async () => {
    const { client, rpcs } = fakeClient(base)
    const r = await lendMoney(client, { person: "Rahul", amount: "5,000", accountId: "hdfc", lentOn: "2026-11-28", expectedOn: "2026-12-15", idempotencyKey: KEY })
    expect(r).toEqual({ status: "success", message: "Money lent saved.", id: "new-id" })
    expect(rpcs).toEqual([
      {
        fn: "lend_money",
        args: {
          p_idempotency_key: KEY,
          p_person: "Rahul",
          p_amount_minor: 5_000_00,
          p_from_account_id: "hdfc",
          p_lent_on: "2026-11-28",
          p_expected_on: "2026-12-15",
          p_note: undefined,
          p_allow_shortfall: false,
        },
      },
    ])
  })

  it("asks before lending more than the account holds, without calling the database", async () => {
    const { client, rpcs } = fakeClient(base)
    const r = await lendMoney(client, { person: "Meena", amount: "1,000", accountId: "cash", idempotencyKey: KEY })
    expect(r).toMatchObject({ status: "error", shortfallMinor: 950_00, fieldErrors: { accountId: "You need ₹950 more in Cash in hand to lend this" } })
    expect(rpcs).toEqual([])
  })

  it("refuses a lent account as the source", async () => {
    const { client, rpcs } = fakeClient(base)
    const r = await lendMoney(client, { person: "Rahul", amount: "10", accountId: "rahul-lent", idempotencyKey: KEY })
    expect(r).toMatchObject({ status: "error", fieldErrors: { accountId: "Choose the account the money came from" } })
    expect(rpcs).toEqual([])
  })
})

describe("receiveLentMoney", () => {
  const tables = {
    ...base,
    lending_progress: [
      { lending_id: LENDING, person: "Rahul", lent_on: "2026-11-28", lent_minor: 5_000_00, from_account_id: "hdfc", expected_on: null, received_minor: 2_000_00, owed_minor: 3_000_00 },
    ],
    lending_events: [],
  }
  it("\"Mark settled\" sends the rest and says it is settled", async () => {
    const { client, rpcs } = fakeClient(tables)
    const r = await receiveLentMoney(client, { lendingId: LENDING, amount: "3,000", accountId: "hdfc", idempotencyKey: KEY })
    expect(r).toEqual({ status: "success", message: "Settled: Rahul has paid it all back.", id: "new-id" })
    expect(rpcs[0]).toEqual({
      fn: "receive_lent_money",
      args: { p_lending_id: LENDING, p_idempotency_key: KEY, p_account_id: "hdfc", p_received_on: "2026-11-29", p_amount_minor: 3_000_00 },
    })
  })

  it("refuses more than is still owed", async () => {
    const { client } = fakeClient(tables)
    expect(await receiveLentMoney(client, { lendingId: LENDING, amount: "3,000.01", accountId: "hdfc", idempotencyKey: KEY })).toMatchObject({
      fieldErrors: { amount: "That's more than is still owed (₹3,000)" },
    })
  })

  it("explains the undo when the database says it is written off", async () => {
    const { client } = fakeClient(tables, { data: null, error: { code: "FC073", message: "x" } })
    expect(await receiveLentMoney(client, { lendingId: LENDING, amount: "100", accountId: "hdfc", idempotencyKey: KEY })).toEqual({
      status: "error",
      message: "This is marked \"won't get it back\". Undo that first.",
    })
  })
})

describe("write-off and its undo", () => {
  it("\"Won't get it back\" says it now counts as spending; the undo is one call", async () => {
    const { client, rpcs } = fakeClient(base, { data: { id: "event-1" }, error: null })
    expect(await writeOffLending(client, { lendingId: LENDING, idempotencyKey: KEY })).toMatchObject({ status: "success", id: "event-1" })
    expect(await voidLendingEvent(client, { eventId: "event-1", idempotencyKey: KEY, kind: "written_off" })).toMatchObject({
      message: "Undone: it's owed to you again.",
    })
    expect(rpcs.map((r) => r.fn)).toEqual(["write_off_lending", "void_lending_event"])
  })
})

describe("lendingErrorMessage", () => {
  it("maps the Money lent codes with the amounts", () => {
    expect(lendingErrorMessage({ code: "FC069", details: "300000" }, { currency: "INR" })).toEqual({ message: "That's more than is still owed (₹3,000)", field: "amount" })
    expect(lendingErrorMessage({ code: "FC070", details: "200000" }, { currency: "INR" })).toEqual({ message: "Enter at least what has come back (₹2,000)", field: "amount" })
    expect(lendingErrorMessage({ code: "FC035", details: "95000" }, { currency: "INR", accountName: "Cash in hand" })).toMatchObject({ shortfallMinor: 950_00 })
    expect(lendingErrorMessage({ code: "FC074" }, { dateField: "lentOn" })).toEqual({ message: "That's after money came back.", field: "lentOn" })
    expect(lendingErrorMessage({ code: "FC068" }).message).toContain("Money lent")
    expect(lendingErrorMessage({ code: "23514", message: "violates check constraint \"lendings_person\"" })).toMatchObject({ field: "person" })
  })
})

describe("loadLendings", () => {
  it("lists open lendings by return date, then closed ones, with receipts and the Owed to you total", async () => {
    const row = (id: string, person: string, extra: Record<string, unknown>) => ({
      lending_id: id,
      user_id: "user-1",
      account_id: `${id}-acct`,
      person,
      note: null,
      currency: "INR",
      created_at: "2026-11-28T00:00:00Z",
      lent_on: "2026-11-01",
      from_account_id: "hdfc",
      expected_on: null,
      last_received_on: null,
      received_count: 0,
      received_minor: 0,
      written_off_minor: 0,
      written_off_on: null,
      ...extra,
    })
    const { client } = fakeClient({
      ...base,
      lending_progress: [
        row("l-settled", "Sita", { lent_minor: 1_000_00, received_minor: 1_000_00, owed_minor: 0, status: "settled" }),
        row("l-later", "Meena", { lent_minor: 2_000_00, owed_minor: 2_000_00, status: "open", expected_on: "2026-12-20" }),
        row("l-rahul", "Rahul", { lent_minor: 5_000_00, received_minor: 2_000_00, owed_minor: 3_000_00, status: "open", expected_on: "2026-12-15" }),
      ],
      lending_events: [
        { id: "e1", lending_id: "l-rahul", kind: "received", transaction_id: "t1", voided_at: null },
        { id: "e2", lending_id: "l-settled", kind: "received", transaction_id: "t2", voided_at: null },
      ],
      transactions: [
        { id: "t1", amount_minor: 2_000_00, occurred_on: "2026-11-20", counter_account_id: "cash" },
        { id: "t2", amount_minor: 1_000_00, occurred_on: "2026-11-10", counter_account_id: "hdfc" },
      ],
    })
    const r = await loadLendings(client)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.lendings.map((l) => l.person)).toEqual(["Rahul", "Meena", "Sita"])
    expect(r.data.owedToYouMinor).toBe(5_000_00)
    expect(r.data.lendings[0]).toMatchObject({
      fromAccountName: "HDFC Bank",
      owedMinor: 3_000_00,
      receipts: [{ eventId: "e1", accountName: "Cash in hand", receivedOn: "2026-11-20", amountMinor: 2_000_00 }],
    })
  })
})

describe("editLending (one Edit, web and phone)", () => {
  const tables = {
    ...base,
    lending_progress: [
      { lending_id: LENDING, person: "Rahul", lent_on: "2026-11-10", lent_minor: 5_000_00, from_account_id: "hdfc", expected_on: "2026-11-20", received_minor: 0, owed_minor: 5_000_00 },
    ],
    lending_events: [],
  }
  const input = { lendingId: LENDING, person: "Rahul K", expectedOn: "2026-12-10", note: "", amount: "4,000", accountId: "hdfc", idempotencyKey: KEY, currentExpectedOn: "2026-11-20" }

  it("saves nothing when nothing changed", async () => {
    const { client, rpcs } = fakeClient(tables)
    expect(await editLending(client, { ...input, lentOn: "2026-11-10" })).toEqual({ status: "error", message: "Nothing has changed." })
    expect(rpcs).toEqual([])
  })

  it("saves the money part first, then the details", async () => {
    const { client, rpcs } = fakeClient(tables)
    const r = await editLending(client, { ...input, lentOn: "2026-11-10", changeMoney: "true", changeDetails: "true" })
    expect(r.status).toBe("success")
    expect(rpcs.map((c) => c.fn)).toEqual(["edit_lending_money", "update_lending"])
  })

  it("moves the return date first when the new lent date is after it", async () => {
    const { client, rpcs } = fakeClient(tables)
    await editLending(client, { ...input, lentOn: "2026-11-25", changeMoney: "true", changeDetails: "true" })
    expect(rpcs[0]?.fn).toBe("update_lending")
  })
})
