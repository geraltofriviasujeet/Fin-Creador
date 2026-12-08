import { describe, expect, it } from "vitest"
import type { PayingAccount } from "@fin-creador/schemas"
import type { SipData, SipRow } from "./sips"
import { type DepositRow, type HoldingRow, type Instrument, type SaleRow, buildInvestmentsView } from "./view"

// Expected figures are worked out by hand from the scaled values (4 decimals) and checked
// against the domain's own tests (packages/domain/src/investments.test.ts).

const TODAY = "2026-10-27"

const instrument = (id: string, over: Partial<Instrument> = {}): Instrument => ({
  id,
  source: "bse",
  sourceCode: id,
  kind: "share",
  isin: `INE${id}`,
  symbol: null,
  name: id,
  lastPriceScaled: 10_000_000, // ₹1,000
  priceDate: "2026-10-26",
  ...over,
})

let n = 0
const row = (instrumentId: string, unitsScaled: number, buyPriceScaled: number, over: Partial<HoldingRow> = {}): HoldingRow => ({
  id: `h${++n}`,
  instrumentId,
  unitsScaled,
  buyPriceScaled,
  buyDate: "2026-01-15",
  isinAtEntry: `INE${instrumentId}`,
  archivedAt: null,
  createdAt: `2026-10-01T00:00:0${n % 10}Z`,
  accountId: null,
  sipId: null,
  sipDate: null,
  ...over,
})

const view = (holdings: HoldingRow[], list: Instrument[], deposits: DepositRow[] = [], sales: SaleRow[] = [], accounts: PayingAccount[] = []) =>
  buildInvestmentsView({ today: TODAY, holdings, deposits, sales, accounts, instruments: new Map(list.map((i) => [i.id, i])) })

const deposit = (over: Partial<DepositRow>): DepositRow => ({
  id: `d${++n}`,
  bank: "State Bank of India",
  label: null,
  principalMinor: 10_000_000,
  rateBps: 725,
  compounding: "quarterly",
  startDate: "2025-01-15",
  maturityDate: "2026-01-15",
  archivedAt: null,
  createdAt: "2026-10-01T00:00:00Z",
  ...over,
})

describe("buildInvestmentsView", () => {
  it("groups records per instrument with total units, average buy price and profit", () => {
    const v = view(
      [row("Alpha", 100_000, 8_000_000), row("Alpha", 300_000, 9_000_000, { buyDate: "2026-02-01" })],
      [instrument("Alpha")],
    )
    expect(v.groups).toHaveLength(1)
    const g = v.groups[0]!
    expect(g.totalUnitsScaled).toBe(400_000) // 40 units
    expect(g.averageBuyPriceScaled).toBe(8_750_000) // (10 × 800 + 30 × 900) / 40 = ₹875
    expect(g.figures).toEqual({ investedMinor: 3_500_000, valueMinor: 4_000_000, profitMinor: 500_000, profitBps: 1_429 })
    expect(g.records.map((r) => r.figures.profitMinor)).toEqual([200_000, 300_000])
    expect(v.totals).toMatchObject({ investedMinor: 3_500_000, valueMinor: 4_000_000, profitMinor: 500_000, pricedCount: 2, unpricedCount: 0 })
    expect(v.pricesAsOf).toBe("2026-10-26")
  })

  it("shows a loss with a negative profit", () => {
    const v = view([row("Beta", 50_000, 12_000_000)], [instrument("Beta")])
    expect(v.groups[0]!.figures).toEqual({ investedMinor: 600_000, valueMinor: 500_000, profitMinor: -100_000, profitBps: -1_667 })
  })

  it("values every holding at its last price, whatever its age, and ages the badge", () => {
    const v = view(
      [row("Fresh", 10_000, 10_000_000), row("Old", 10_000, 10_000_000), row("Gone", 20_000, 5_000_000)],
      [instrument("Fresh"), instrument("Old", { priceDate: "2026-10-19" }), instrument("Gone", { priceDate: "2026-09-26" })],
    )
    const by = Object.fromEntries(v.groups.map((g) => [g.instrument.id, g]))
    expect(by.Fresh!.priceAge).toBe("fresh")
    expect(by.Old!.priceAge).toBe("old")
    expect(by.Gone!.priceAge).toBe("stale")
    // 2 units × ₹1,000 against 2 × ₹500 invested: still counted.
    expect(by.Gone!.figures).toEqual({ investedMinor: 100_000, valueMinor: 200_000, profitMinor: 100_000, profitBps: 10_000 })
    expect(v.totals).toMatchObject({ investedMinor: 300_000, valueMinor: 400_000, profitMinor: 100_000, pricedCount: 3, unpricedCount: 0 })
    expect(v.pricesAsOf).toBe("2026-10-26")
  })

  it("totals each category: shares, mutual funds, ETFs and (none yet) fixed deposits", () => {
    const v = view(
      [row("S1", 10_000, 8_000_000), row("S2", 10_000, 12_000_000), row("F1", 1_000_000, 100_000), row("E1", 20_000, 2_500_000)],
      [
        instrument("S1"),
        instrument("S2"),
        instrument("F1", { source: "amfi", kind: "fund", lastPriceScaled: 120_000 }),
        instrument("E1", { kind: "etf", lastPriceScaled: 2_594_800 }),
      ],
    )
    expect(v.categories.map((c) => c.category)).toEqual(["shares", "funds", "etfs", "fds"])
    const [shares, funds, etfs, fds] = v.categories
    // Shares: 1 × 800 + 1 × 1,200 invested, 2 × 1,000 value.
    expect(shares).toMatchObject({ count: 2, totals: { investedMinor: 200_000, valueMinor: 200_000, profitMinor: 0 } })
    // Funds: 100 units, ₹10 → ₹12.
    expect(funds).toMatchObject({ count: 1, totals: { investedMinor: 100_000, valueMinor: 120_000, profitMinor: 20_000, profitBps: 2_000 } })
    // ETFs: 2 units, ₹250 → ₹259.48.
    expect(etfs).toMatchObject({ count: 1, totals: { investedMinor: 50_000, valueMinor: 51_896, profitMinor: 1_896, profitBps: 379 } })
    expect(fds).toMatchObject({ count: 0, totals: { investedMinor: 0, valueMinor: 0 } })
    expect(v.totals).toMatchObject({ investedMinor: 350_000, valueMinor: 371_896, profitMinor: 21_896 })
  })

  it("flags a changed identifier, but not when the record has none", () => {
    const v = view(
      [row("Gamma", 10_000, 1, { isinAtEntry: "INE000OLD011" }), row("Delta", 10_000, 1, { isinAtEntry: null })],
      [instrument("Gamma"), instrument("Delta")],
    )
    const by = Object.fromEntries(v.groups.map((g) => [g.instrument.id, g]))
    expect(by.Gamma!.identifierChanged).toBe(true)
    expect(by.Gamma!.records[0]!.identifierChanged).toBe(true)
    expect(by.Delta!.identifierChanged).toBe(false)
  })

  it("keeps archived records out of the groups and totals", () => {
    const v = view([row("Alpha", 10_000, 1), row("Alpha", 10_000, 1, { archivedAt: "2026-10-20T00:00:00Z" })], [instrument("Alpha")])
    expect(v.groups[0]!.records).toHaveLength(1)
    expect(v.archived).toHaveLength(1)
    expect(v.totals.pricedCount + v.totals.unpricedCount).toBe(1)
  })

  it("values deposits today and adds them as the fixed deposits category", () => {
    const v = view(
      [row("Alpha", 100_000, 8_000_000)], // 10 × ₹800 → ₹1,000
      [instrument("Alpha")],
      [
        deposit({ maturityDate: "2027-01-15", startDate: "2026-01-15" }), // 285 days in: 3 quarters + 12 days
        deposit({}), // matured on 15 Jan 2026: ₹1,07,449.50
        deposit({ archivedAt: "2026-10-20T00:00:00Z" }),
      ],
    )
    expect(v.deposits.map((d) => d.maturityDate)).toEqual(["2026-01-15", "2027-01-15"]) // soonest first
    expect(v.deposits[0]!.figures).toMatchObject({ accruedValueMinor: 10_744_950, matured: true, daysLeft: 0 })
    expect(v.deposits[1]!.figures).toMatchObject({ matured: false, daysLeft: 80 })
    expect(v.archivedDeposits).toHaveLength(1)
    const fds = v.categories.find((c) => c.category === "fds")!
    expect(fds.count).toBe(2)
    expect(fds.totals.investedMinor).toBe(20_000_000)
    expect(fds.totals.valueMinor).toBe(10_744_950 + v.deposits[1]!.figures.accruedValueMinor)
    expect(v.totals.investedMinor).toBe(800_000 + 20_000_000)
    expect(v.totals.valueMinor).toBe(1_000_000 + fds.totals.valueMinor)
  })

  it("is empty without records", () => {
    const v = view([], [])
    expect(v).toMatchObject({ groups: [], archived: [], pricesAsOf: null })
    expect(v.totals).toMatchObject({ investedMinor: 0, valueMinor: 0, profitMinor: 0, profitBps: null })
  })
})

describe("buildInvestmentsView: sales and accounts (14.8b)", () => {
  const acct = (id: string): PayingAccount => ({ id, name: id, currency: "INR", balanceMinor: 0, openingBalanceDate: "2026-01-01" })
  const sale = (instrumentId: string, unitsScaled: number, priceScaled: number, over: Partial<SaleRow> = {}): SaleRow => ({
    id: `s${++n}`,
    instrumentId,
    unitsScaled,
    priceScaled,
    soldOn: "2026-03-01",
    accountId: null,
    createdAt: "2026-10-02T00:00:00Z",
    ...over,
  })

  it("a part sale: fewer units, same average, realised on the holding and in total", () => {
    // 100 at ₹1,100 and 100 at ₹1,300 (average ₹1,200); 20 sold at ₹1,220: realised +₹400.
    const v = view(
      [row("TATA", 1_000_000, 11_000_000), row("TATA", 1_000_000, 13_000_000)],
      [instrument("TATA")],
      [],
      [sale("TATA", 200_000, 12_200_000)],
    )
    expect(v.groups[0]).toMatchObject({ totalUnitsScaled: 1_800_000, averageBuyPriceScaled: 12_000_000, realisedMinor: 40_000 })
    expect(v.groups[0]?.sales[0]?.amountMinor).toBe(2_440_000)
    expect(v.realisedMinor).toBe(40_000)
    expect(v.hasSales).toBe(true)
    // 180 units at ₹1,200 invested, valued at ₹1,000.
    expect(v.totals).toMatchObject({ investedMinor: 21_600_000, valueMinor: 18_000_000 })
  });

  it("existing holdings with no sales keep exactly the same totals", () => {
    const holdings = [row("A", 955_190, 523_456), row("A", 401_234, 498_765), row("B", 100_000, 12_500_000)]
    const v = view(holdings, [instrument("A"), instrument("B")])
    expect(v.realisedMinor).toBe(0)
    expect(v.hasSales).toBe(false)
    expect(v.totals).toEqual(view(holdings, [instrument("A"), instrument("B")]).totals)
    expect(v.totals.investedMinor).toBe(
      Math.round((955_190 * 523_456 + 401_234 * 498_765 + 100_000 * 12_500_000) / 1_000_000),
    )
  });

  it("defaults: the last-used buy account; for a sale the last sale's, then the last buy's", () => {
    const accounts = [acct("a1"), acct("a2"), acct("a3")]
    const none = view([row("A", 10_000, 10_000)], [instrument("A")], [], [], accounts)
    expect(none).toMatchObject({ defaultBuyAccountId: null, defaultSaleAccountId: "a1" })
    const bought = view(
      [row("A", 10_000, 10_000, { accountId: "a2", createdAt: "2026-10-01T00:00:01Z" }), row("A", 10_000, 10_000, { accountId: "a3", createdAt: "2026-10-01T00:00:02Z", buyDate: "2026-01-01" })],
      [instrument("A")],
      [],
      [],
      accounts,
    )
    expect(bought).toMatchObject({ defaultBuyAccountId: "a3", defaultSaleAccountId: "a3" })
    const sold = view([row("A", 10_000, 10_000, { accountId: "a2" })], [instrument("A")], [], [sale("A", 1, 1, { accountId: "a1" })], accounts)
    expect(sold).toMatchObject({ defaultBuyAccountId: "a2", defaultSaleAccountId: "a1" })
    // An account no longer offered (archived) is not a default.
    expect(view([row("A", 10_000, 10_000, { accountId: "gone" })], [instrument("A")], [], [], accounts).defaultBuyAccountId).toBeNull()
  });
});

describe("SIPs (14.8c)", () => {
  const fund = instrument("F9", { source: "amfi", kind: "fund", lastPriceScaled: 600_000, name: "Example Flexi Cap Fund" }) // NAV ₹60
  const other = instrument("F8", { source: "amfi", kind: "fund", lastPriceScaled: 100_000, name: "Example Liquid Fund" })
  const sip = (id: string, instrumentId: string, over: Partial<SipRow> = {}): SipRow => ({
    id,
    instrumentId,
    amountMinor: 500_000,
    dayOfMonth: 5,
    startDate: "2026-09-05",
    endDate: null,
    accountId: null,
    pausedOn: null,
    createdAt: `2026-09-0${id.length}T00:00:00Z`,
    ...over,
  })
  const build = (holdings: HoldingRow[], sips: SipRow[], skips: SipData["skips"] = []) =>
    buildInvestmentsView({
      today: TODAY,
      holdings,
      deposits: [],
      sales: [],
      accounts: [],
      instruments: new Map([fund, other].map((i) => [i.id, i])),
      sipData: { sips, skips, recorded: holdings.flatMap((h) => (h.sipId && h.sipDate ? [{ sipId: h.sipId, sipDate: h.sipDate }] : [])) },
    })

  it("an SIP on a fund not held is listed, and the holding appears with the first recorded instalment", () => {
    const before = build([], [sip("s1", "F9")])
    expect(before.groups).toEqual([])
    expect(before.sips.map((s) => [s.id, s.label, s.due])).toEqual([["s1", "SIP due", ["2026-09-05", "2026-10-05"]]])

    // ₹5,000 at NAV ₹50 = 100 units.
    const after = build([row("F9", 1_000_000, 500_000, { buyDate: "2026-09-05", sipId: "s1", sipDate: "2026-09-05" })], [sip("s1", "F9")])
    expect(after.groups.map((g) => [g.instrument.id, g.totalUnitsScaled, g.sips.map((s) => s.id)])).toEqual([["F9", 1_000_000, ["s1"]]])
    expect(after.sips[0]).toMatchObject({ label: "SIP due", due: ["2026-10-05"], investedMinor: 500_000 })
    expect(after.sips[0]!.history).toEqual([
      { kind: "recorded", date: "2026-09-05", holdingId: expect.any(String), buyDate: "2026-09-05", unitsScaled: 1_000_000, buyPriceScaled: 500_000, amountMinor: 500_000, archived: false },
    ])
  })

  it("tab totals: active count and monthly from running SIPs, invested and current value of the SIPs' own units", () => {
    const v = build(
      [
        row("F9", 1_000_000, 500_000, { sipId: "s1", sipDate: "2026-09-05" }), // ₹5,000 by SIP
        row("F9", 1_000_000, 550_000, { sipId: "s1", sipDate: "2026-10-05" }), // ₹5,500 by SIP
        row("F9", 2_000_000, 400_000), // ₹8,000 bought outside the SIP
        row("F8", 1_000_000, 100_000, { sipId: "s3", sipDate: "2026-09-05", archivedAt: "2026-10-01T00:00:00Z" }), // archived: left out
      ],
      [sip("s1", "F9"), sip("s22", "F8", { amountMinor: 200_000, pausedOn: "2026-10-01" }), sip("s3", "F8", { amountMinor: 100_000, endDate: "2026-09-05" })],
      [{ id: "k1", sipId: "s22", occurrenceDate: "2026-09-05", reason: null }],
    )
    expect(v.sips.map((s) => [s.id, s.label])).toEqual([
      ["s1", "Active"],
      ["s3", "Stopped"],
      ["s22", "Paused"],
    ])
    expect(v.sipTotals).toEqual({
      activeCount: 1,
      monthlyMinor: 500_000,
      investedMinor: 1_050_000,
      valueMinor: 1_200_000, // s1's 200 units of F9 at ₹60; the 200 units bought outside the SIP and the archived F8 left out
    })
    expect(v.sips.map((s) => [s.id, s.unitsHeldScaled, s.valueMinor])).toEqual([
      ["s1", 2_000_000, 1_200_000],
      ["s3", 0, 0],
      ["s22", 0, 0],
    ])
    // A stopped SIP stays on the SIPs tab but not under its holding.
    expect(v.groups.find((g) => g.instrument.id === "F9")!.sips.map((s) => s.id)).toEqual(["s1"])
  })
})
