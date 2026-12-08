import { describe, expect, it } from "vitest"
import type { UserClient } from "../income/client"
import { deleteHolding, deleteSale, saveHolding, saveSale, setHoldingArchived } from "./writers"

const KEY = "e7000000-0000-4000-8000-000000000001"
const HOLDING = "97000000-0000-4000-8000-000000000001"
const INSTRUMENT = "a7000000-0000-4000-8000-000000000001"

type Call = { table: string; op: string; values?: Record<string, unknown>; filters: [string, unknown][] }
type Answer = { data: unknown; error: { code: string; message: string; details?: string } | null }

/** Stand-in for the signed-in user's client; `answer` decides what each table call returns. */
function fakeClient(answer: (call: Call) => Answer) {
  const calls: Call[] = []
  const query = (table: string) => {
    const call: Call = { table, op: "select", filters: [] }
    const settle = async () => {
      calls.push(call)
      return answer(call)
    }
    const builder = {
      select: () => builder,
      insert: (values: Record<string, unknown>) => Object.assign(call, { op: "insert", values }) && builder,
      update: (values: Record<string, unknown>) => Object.assign(call, { op: "update", values }) && builder,
      delete: () => Object.assign(call, { op: "delete" }) && builder,
      eq: (column: string, value: unknown) => (call.filters.push([column, value]), builder),
      not: (column: string, operator: string, value: unknown) => (call.filters.push([`not.${column}.${operator}`, value]), builder),
      is: (column: string, value: unknown) => (call.filters.push([`is.${column}`, value]), builder),
      single: settle,
      maybeSingle: settle,
      then: (resolve: (a: Answer) => unknown, reject: (e: unknown) => unknown) => settle().then(resolve, reject),
    }
    return builder
  }
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    from: query,
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === "user_local_today") return { data: "2026-10-26", error: null }
      const call: Call = { table: `rpc:${fn}`, op: "rpc", values: args, filters: [] }
      calls.push(call)
      return answer(call)
    },
  }
  return { client: client as unknown as UserClient, calls }
}

const input = { instrumentId: INSTRUMENT, units: "12.5", buyPrice: "1,250.50", buyDate: "2026-10-01", idempotencyKey: KEY }
const duplicate = { code: "23505", message: 'duplicate key value violates unique constraint "investments_idempotency_unique"' }

describe("saveHolding", () => {
  it("adds a record with scaled units and price, without isin_at_entry", async () => {
    const { client, calls } = fakeClient(() => ({ data: { id: HOLDING }, error: null }))
    expect(await saveHolding(client, input)).toEqual({ status: "success", message: "Holding added.", holdingId: HOLDING })
    const insert = calls.find((c) => c.op === "insert")
    expect(insert?.values).toEqual({
      instrument_id: INSTRUMENT,
      units_scaled: 125_000,
      buy_price_scaled: 12_505_000,
      buy_date: "2026-10-01",
      account_id: null,
      idempotency_key: KEY,
    })
  })

  it("returns the existing record when the request key was already used (double submit)", async () => {
    const { client, calls } = fakeClient((call) =>
      call.op === "insert" ? { data: null, error: duplicate } : { data: { id: HOLDING }, error: null },
    )
    expect(await saveHolding(client, input)).toEqual({ status: "success", message: "Holding added.", holdingId: HOLDING })
    expect(calls.filter((c) => c.op === "insert")).toHaveLength(1)
    expect(calls.at(-1)).toMatchObject({ table: "investments", op: "select", filters: [["idempotency_key", KEY]] })
  })

  it("reports other unique violations as errors", async () => {
    const { client } = fakeClient(() => ({ data: null, error: { code: "23505", message: 'violates unique constraint "investments_pkey"' } }))
    expect((await saveHolding(client, input)).status).toBe("error")
  })

  it("edits in place without the instrument or request key", async () => {
    const { client, calls } = fakeClient(() => ({ data: [{ id: HOLDING }], error: null }))
    expect(await saveHolding(client, { ...input, holdingId: HOLDING })).toEqual({ status: "success", message: "Purchase saved.", holdingId: HOLDING })
    const update = calls.find((c) => c.op === "update")
    expect(update?.values).toEqual({ units_scaled: 125_000, buy_price_scaled: 12_505_000, buy_date: "2026-10-01" })
    expect(update?.filters).toEqual([["id", HOLDING]])
  })

  it("maps database errors to the form field", async () => {
    const { client } = fakeClient(() => ({ data: null, error: { code: "FC028", message: "x" } }))
    expect(await saveHolding(client, input)).toEqual({
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: { buyDate: "The buy date can't be in the future." },
    })
  })

  it("does not write when the form is invalid", async () => {
    const { client, calls } = fakeClient(() => ({ data: null, error: null }))
    expect((await saveHolding(client, { ...input, units: "0" })).status).toBe("error")
    expect(calls).toHaveLength(0)
  })
})

describe("archive, restore and delete", () => {
  it("archives and restores by id (the database stamps the time)", async () => {
    const { client, calls } = fakeClient(() => ({ data: [{ id: HOLDING }], error: null }))
    expect(await setHoldingArchived(client, { holdingId: HOLDING, archived: true })).toEqual({
      status: "success",
      message: "Holding archived.",
      holdingId: HOLDING,
    })
    expect(calls[0]).toMatchObject({ table: "investments", op: "update", filters: [["id", HOLDING]] })
    expect(typeof calls[0]?.values?.archived_at).toBe("string")
    expect(await setHoldingArchived(client, { holdingId: HOLDING, archived: false })).toMatchObject({ message: "Holding restored." })
    expect(calls[1]?.values).toEqual({ archived_at: null })
  })

  it("reports a record it can't see (another user's, or gone)", async () => {
    const { client } = fakeClient(() => ({ data: [], error: null }))
    expect(await setHoldingArchived(client, { holdingId: HOLDING, archived: true })).toEqual({
      status: "error",
      message: "We couldn't find that holding. Reload and try again.",
    })
  })

  it("maps an edit of an archived record to its message", async () => {
    const { client } = fakeClient(() => ({ data: null, error: { code: "FC027", message: "x" } }))
    expect(await saveHolding(client, { ...input, holdingId: HOLDING })).toEqual({
      status: "error",
      message: "This holding is archived. Restore it first.",
    })
  })

  it("deletes a purchase, active or archived, through the database function (14.8b)", async () => {
    const { client, calls } = fakeClient(() => ({ data: null, error: null }))
    expect(await deleteHolding(client, { holdingId: HOLDING })).toEqual({ status: "success", message: "Purchase deleted." })
    expect(calls[0]).toMatchObject({ table: "rpc:delete_investment_purchase", values: { p_id: HOLDING } })

    const sold = fakeClient(() => ({ data: null, error: { code: "FC081", message: "x" } }))
    expect(await deleteHolding(sold.client, { holdingId: HOLDING })).toEqual({
      status: "error",
      message: "Some of these units were sold. Delete those sales first.",
    })

    const gone = fakeClient(() => ({ data: null, error: { code: "FC008", message: "x" } }))
    expect(await deleteHolding(gone.client, { holdingId: HOLDING })).toEqual({
      status: "error",
      message: "We couldn't find that holding. Reload and try again.",
    })
  })
})

describe("saveHolding: a fund bought by amount (14.8b)", () => {
  const byAmount = { instrumentId: INSTRUMENT, entry: "amount", amount: "5,000", units: "", buyPrice: "", buyDate: "2026-10-20", idempotencyKey: KEY }
  const nav = (priceDate: string) => (call: Call): Answer =>
    call.table === "instruments" ? { data: { last_price_scaled: 523_456, price_date: priceDate }, error: null } : { data: { id: HOLDING }, error: null }

  it("uses the NAV we hold when it is the buy date's", async () => {
    const { client, calls } = fakeClient(nav("2026-10-20"))
    expect(await saveHolding(client, byAmount)).toMatchObject({ status: "success" })
    expect(calls.find((c) => c.op === "insert")?.values).toMatchObject({ units_scaled: 955_190, buy_price_scaled: 523_456 })
  })

  it("asks for the units or the NAV when the NAV we hold is from another day", async () => {
    const { client, calls } = fakeClient(nav("2026-10-23"))
    const out = await saveHolding(client, byAmount)
    expect(out).toMatchObject({ status: "error", fieldErrors: { units: expect.stringContaining("Enter the units from your statement, or the NAV") } })
    expect(calls.some((c) => c.op === "insert")).toBe(false)
  })

  it("takes the units or the NAV typed by the person without looking anything up", async () => {
    const { client, calls } = fakeClient(nav("2026-10-23"))
    expect(await saveHolding(client, { ...byAmount, buyPrice: "52.3456" })).toMatchObject({ status: "success" })
    expect(calls.some((c) => c.table === "instruments")).toBe(false)
  })
})

describe("buy paid from an account (14.8b)", () => {
  const ACCOUNT = "a1000000-0000-4000-8000-000000000001"

  it("sends the account; \"Already own this\" sends none", async () => {
    const paid = fakeClient(() => ({ data: { id: HOLDING }, error: null }))
    await saveHolding(paid.client, { ...input, accountId: ACCOUNT })
    expect(paid.calls.find((c) => c.op === "insert")?.values).toMatchObject({ account_id: ACCOUNT })
    const owned = fakeClient(() => ({ data: { id: HOLDING }, error: null }))
    await saveHolding(owned.client, { ...input, accountId: "none" })
    expect(owned.calls.find((c) => c.op === "insert")?.values).toMatchObject({ account_id: null })
  })

  it("an edit can change the account", async () => {
    const { client, calls } = fakeClient(() => ({ data: [{ id: HOLDING }], error: null }))
    await saveHolding(client, { ...input, holdingId: HOLDING, accountId: ACCOUNT })
    expect(calls.find((c) => c.op === "update")?.values).toMatchObject({ account_id: ACCOUNT })
  })

  it("puts account errors on the account field", async () => {
    const { client } = fakeClient(() => ({ data: null, error: { code: "FC039", message: "x" } }))
    const r = await saveHolding(client, { ...input, accountId: ACCOUNT })
    expect(r).toMatchObject({ status: "error", fieldErrors: { accountId: expect.stringContaining("opening balance") } })
  })
})

describe("saveSale and deleteSale (14.8b)", () => {
  const SALE = "5a000000-0000-4000-8000-000000000001"
  const ACCOUNT = "a1000000-0000-4000-8000-000000000001"
  const sale = { instrumentId: INSTRUMENT, units: "20", price: "1,300", soldOn: "2026-10-20", accountId: ACCOUNT, idempotencyKey: KEY }
  // 100 units bought (one active purchase), 30 already sold.
  const held = (call: Call): Answer =>
    call.table === "investments"
      ? { data: [{ units_scaled: 1_000_000 }], error: null }
      : call.table === "investment_sales" && call.op === "select" && !call.filters.some(([c]) => c === "idempotency_key")
        ? { data: [{ id: "other", units_scaled: 300_000 }], error: null }
        : { data: { id: SALE }, error: null }

  it("sells into an account", async () => {
    const { client, calls } = fakeClient(held)
    expect(await saveSale(client, sale)).toEqual({ status: "success", message: "Sale saved.", saleId: SALE })
    expect(calls.find((c) => c.op === "insert")?.values).toEqual({
      instrument_id: INSTRUMENT,
      units_scaled: 200_000,
      price_scaled: 13_000_000,
      sold_on: "2026-10-20",
      account_id: ACCOUNT,
      idempotency_key: KEY,
    })
  })

  it("\"Don't add to any account\" sends no account", async () => {
    const { client, calls } = fakeClient(held)
    await saveSale(client, { ...sale, accountId: "none" })
    expect(calls.find((c) => c.op === "insert")?.values).toMatchObject({ account_id: null })
  })

  it("refuses more units than are held, before the database", async () => {
    const { client, calls } = fakeClient(held)
    expect(await saveSale(client, { ...sale, units: "70.0001" })).toMatchObject({
      status: "error",
      fieldErrors: { units: "You can't sell more than you hold (70 units)" },
    })
    expect(calls.some((c) => c.op === "insert")).toBe(false)
  })

  it("maps the database's refusal (FC081) with the units held", async () => {
    const { client } = fakeClient((call) => (call.op === "insert" ? { data: null, error: { code: "FC081", message: "x", details: "500000" } as Answer["error"] } : held(call)))
    expect(await saveSale(client, sale)).toMatchObject({ fieldErrors: { units: "You can't sell more than you hold (50 units)" } })
  })

  it("deletes through the database function", async () => {
    const { client, calls } = fakeClient(() => ({ data: null, error: null }))
    expect(await deleteSale(client, { saleId: SALE })).toEqual({ status: "success", message: "Sale deleted." })
    expect(calls[0]).toMatchObject({ table: "rpc:delete_investment_sale", values: { p_id: SALE } })
  })
})
