import {
  type FdCompounding,
  type FdFigures,
  type HoldingFigures,
  type IsoDate,
  type PortfolioTotals,
  type PriceAge,
  addPortfolioTotals,
  fdFigures,
  fdPortfolioTotals,
  groupHoldings,
  groupsTotals,
  holdingFigures,
  identifierChanged,
  priceAge,
  realisedTotalMinor,
  tradeAmountMinor,
  unitsHeldFrom,
} from "@fin-creador/domain"
import type { PayingAccount } from "@fin-creador/schemas"
import { type SipData, type SipItem, type SipStatusLabel, sipItems, sipStatusLabel } from "./sips"

// The Investments page and the Overview card (Sprint 7), built from the loaded rows with the
// shared domain rules. Pure, so web and mobile show the same figures. Since 14.8b a buy may be
// paid from an account and a sale received into one (the database posts the transfers); the
// holdings themselves are never in Total available.

export type InstrumentKind = "share" | "etf" | "fund"

export type Instrument = {
  id: string
  source: "amfi" | "bse"
  sourceCode: string
  kind: InstrumentKind
  isin: string | null
  symbol: string | null
  name: string
  lastPriceScaled: number
  priceDate: IsoDate
  /** AMFI funds (14.8c, from the refresh): fund house, category, plan and option; null when unknown. */
  fundHouse?: string | null
  category?: string | null
  plan?: "direct" | "regular" | null
  payout?: "growth" | "idcw" | null
}

/** "Zeta Mutual Fund · Equity Scheme - Flexi Cap Fund · Direct · Growth": tells similar schemes apart. */
export function fundDetailsLine(i: Pick<Instrument, "fundHouse" | "category" | "plan" | "payout">): string {
  return [
    i.fundHouse,
    i.category,
    i.plan === "direct" ? "Direct" : i.plan === "regular" ? "Regular" : null,
    i.payout === "growth" ? "Growth" : i.payout === "idcw" ? "IDCW" : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

export type HoldingRow = {
  id: string
  instrumentId: string
  unitsScaled: number
  buyPriceScaled: number
  buyDate: IsoDate
  isinAtEntry: string | null
  archivedAt: string | null
  createdAt: string
  /** Paid from (14.8b); null = bought earlier, no money moved. */
  accountId: string | null
  /** The SIP instalment this purchase records (14.8c), or null. */
  sipId: string | null
  sipDate: IsoDate | null
}

/** A sale (14.8b). */
export type SaleRow = {
  id: string
  instrumentId: string
  unitsScaled: number
  priceScaled: number
  soldOn: IsoDate
  /** Received in; null = "Don't add to any account". */
  accountId: string | null
  createdAt: string
}

export type SaleItem = SaleRow & { amountMinor: number }

export type DepositRow = {
  id: string
  bank: string
  label: string | null
  principalMinor: number
  rateBps: number
  compounding: FdCompounding
  startDate: IsoDate
  maturityDate: IsoDate
  archivedAt: string | null
  createdAt: string
}

export type DepositItem = DepositRow & { figures: FdFigures }

export type InvestmentsData = {
  today: IsoDate
  holdings: HoldingRow[]
  sales: SaleRow[]
  /** Active bank, cash and other accounts in INR: "Paid from" and "Received in". */
  accounts: PayingAccount[]
  deposits: DepositRow[]
  /** SIPs (14.8c), their skips and the instalments recorded; absent = none. */
  sipData?: SipData
  /** The instruments the holdings and SIPs refer to, by id. */
  instruments: ReadonlyMap<string, Instrument>
}

export type HoldingItem = HoldingRow & {
  instrument: Instrument
  figures: HoldingFigures
  /** The instrument's ISIN differs from the one saved with the record. */
  identifierChanged: boolean
}

export type HoldingGroup = {
  instrument: Instrument
  records: HoldingItem[]
  totalUnitsScaled: number
  averageBuyPriceScaled: number
  /** Of the units held (after sales), at the average cost. */
  figures: HoldingFigures
  /** Oldest first (14.8b). */
  sales: SaleItem[]
  /** Realised gain or loss on the sales (14.8b); 0 with none. */
  realisedMinor: number
  /** This fund's SIPs that are not stopped (14.8c). */
  sips: SipItem[]
  /** "Old price" after 7 days, "Stale, over 30 days" after 30; always valued at the last price. */
  priceAge: PriceAge
  identifierChanged: boolean
}

/** The tabs and the by-category lines. */
export const INVESTMENT_CATEGORIES = ["shares", "funds", "etfs", "fds"] as const
export type InvestmentCategory = (typeof INVESTMENT_CATEGORIES)[number]

export const CATEGORY_OF_KIND: Record<InstrumentKind, InvestmentCategory> = { share: "shares", fund: "funds", etf: "etfs" }

export type CategoryTotals = {
  category: InvestmentCategory
  /** Instruments held (groups), or deposits, in this category. */
  count: number
  totals: PortfolioTotals
  /** Realised gain or loss on this category's sales (14.8b). */
  realisedMinor: number
}

export type InvestmentsView = {
  today: IsoDate
  groups: HoldingGroup[]
  archived: HoldingItem[]
  /** Active fixed deposits, soonest maturity first. */
  deposits: DepositItem[]
  archivedDeposits: DepositItem[]
  totals: PortfolioTotals
  /** Holdings and deposits together. Shares, mutual funds, ETFs and fixed deposits below, always in that order. */
  categories: CategoryTotals[]
  /** The newest price date among the active holdings; null when there are none (deposits have no price). */
  pricesAsOf: IsoDate | null
  /** Realised gain or loss on all sales (14.8b). */
  realisedMinor: number
  /** Whether anything was ever sold: the realised total shows only then. */
  hasSales: boolean
  accounts: PayingAccount[]
  /** "Paid from" for a new buy: the account of the latest linked buy, if still active; else none ("Already own this"). */
  defaultBuyAccountId: string | null
  /** "Received in" for a new sale: the latest sale's account, else the latest buy's, else the first account. */
  defaultSaleAccountId: string | null
  /** Every SIP (14.8c), stopped ones too, with its fund (held or not): the SIPs tab. */
  sips: SipView[]
  /** The SIPs tab's summary card. */
  sipTotals: SipTotals
}

/** One instalment in an SIP's history: recorded (a purchase) or skipped. Newest first. */
export type SipInstalment =
  | { kind: "recorded"; date: IsoDate; holdingId: string; buyDate: IsoDate; unitsScaled: number; buyPriceScaled: number; amountMinor: number; archived: boolean }
  | { kind: "skipped"; date: IsoDate; skipId: string; reason: string | null }

export type SipView = SipItem & {
  instrument: Instrument
  label: SipStatusLabel
  /** Money put in through this SIP so far: its recorded purchases, archived ones left out. */
  investedMinor: number
  /** Units still held from this SIP's instalments (a sale takes from them in proportion; archived left out). */
  unitsHeldScaled: number
  /** Those units at the fund's latest NAV; null without a price. */
  valueMinor: number | null
  history: SipInstalment[]
}

export type SipTotals = {
  /** Running SIPs (not paused or stopped). */
  activeCount: number
  /** The running SIPs' monthly amounts. */
  monthlyMinor: number
  /** Every SIP's recorded purchases (archived left out). */
  investedMinor: number
  /** Every SIP's own units still held, at the latest NAV (units bought outside an SIP left out). */
  valueMinor: number
}

/** Oldest buy first, then the order they were added. */
const byBuyDate = (a: HoldingRow, b: HoldingRow) =>
  a.buyDate === b.buyDate ? a.createdAt.localeCompare(b.createdAt) : a.buyDate < b.buyDate ? -1 : 1

/** Oldest sale first, then the order they were added. */
const bySaleDate = (a: SaleRow, b: SaleRow) => (a.soldOn === b.soldOn ? a.createdAt.localeCompare(b.createdAt) : a.soldOn < b.soldOn ? -1 : 1)

export function buildInvestmentsView(data: InvestmentsData): InvestmentsView {
  const { today, instruments } = data
  // Always the last known price, whatever its age (prices are never 0 or missing).
  const priceOf = (instrumentId: string) => instruments.get(instrumentId)?.lastPriceScaled ?? null
  const item = (row: HoldingRow, instrument: Instrument): HoldingItem => ({
    ...row,
    instrument,
    figures: holdingFigures(row, priceOf(row.instrumentId)),
    identifierChanged: identifierChanged(row.isinAtEntry, instrument.isin),
  })

  // A record whose instrument can't be read is left out (every instrument is readable, so
  // this only guards against a partial load).
  const known = data.holdings.filter((h) => instruments.has(h.instrumentId)).sort(byBuyDate)
  const active = known.filter((h) => !h.archivedAt)
  const archived = known.filter((h) => h.archivedAt).map((h) => item(h, instruments.get(h.instrumentId)!))

  const sales = data.sales.filter((x) => instruments.has(x.instrumentId)).sort(bySaleDate)
  const exactGroups = groupHoldings(active, priceOf, sales)
  const sipData = data.sipData ?? { sips: [], skips: [], recorded: [] }
  const sips: SipView[] = sipItems(sipData, today).flatMap((s) => {
    const instrument = instruments.get(s.instrumentId)
    if (!instrument) return []
    const purchases = data.holdings.filter((h) => h.sipId === s.id)
    const history: SipInstalment[] = [
      ...purchases.map((h) => ({
        kind: "recorded" as const,
        date: h.sipDate ?? h.buyDate,
        holdingId: h.id,
        buyDate: h.buyDate,
        unitsScaled: h.unitsScaled,
        buyPriceScaled: h.buyPriceScaled,
        amountMinor: tradeAmountMinor(h.unitsScaled, h.buyPriceScaled),
        archived: h.archivedAt !== null,
      })),
      ...sipData.skips.filter((k) => k.sipId === s.id).map((k) => ({ kind: "skipped" as const, date: k.occurrenceDate, skipId: k.id, reason: k.reason })),
    ].sort((a, b) => b.date.localeCompare(a.date))
    const investedMinor = history.reduce((sum, h) => (h.kind === "recorded" && !h.archived ? sum + h.amountMinor : sum), 0)
    const unitsHeldScaled = unitsHeldFrom(
      active.filter((h) => h.instrumentId === s.instrumentId),
      sales.filter((x) => x.instrumentId === s.instrumentId),
      (h) => h.sipId === s.id,
    )
    const price = priceOf(s.instrumentId)
    const valueMinor = price ? tradeAmountMinor(unitsHeldScaled, price) : null
    return [{ ...s, instrument, label: sipStatusLabel(s), investedMinor, unitsHeldScaled, valueMinor, history }]
  })
  const live = sips.filter((s) => s.status !== "ended")
  const groups: HoldingGroup[] = exactGroups.map((g) => {
    const instrument = instruments.get(g.instrumentId)!
    const records = g.records.map((r) => item(r, instrument))
    return {
      instrument,
      records,
      totalUnitsScaled: g.totalUnitsScaled,
      averageBuyPriceScaled: g.averageBuyPriceScaled,
      figures: g.figures,
      sales: sales.filter((x) => x.instrumentId === g.instrumentId).map((x) => ({ ...x, amountMinor: tradeAmountMinor(x.unitsScaled, x.priceScaled) })),
      realisedMinor: g.realisedMinor,
      sips: live.filter((s) => s.instrumentId === g.instrumentId),
      priceAge: priceAge(instrument.priceDate, today),
      identifierChanged: records.some((r) => r.identifierChanged),
    }
  })
  const inKind = (category: InvestmentCategory) => exactGroups.filter((g) => CATEGORY_OF_KIND[instruments.get(g.instrumentId)!.kind] === category)
  groups.sort((a, b) => a.instrument.name.localeCompare(b.instrument.name))

  // Deposits: valued today (capped at maturity) with the domain's exact maths.
  const depositItems = data.deposits
    .map((d) => ({ ...d, figures: fdFigures(d, today) }))
    .sort((a, b) => (a.maturityDate === b.maturityDate ? a.createdAt.localeCompare(b.createdAt) : a.maturityDate < b.maturityDate ? -1 : 1))
  const deposits = depositItems.filter((d) => !d.archivedAt)
  const depositTotals = fdPortfolioTotals(deposits)

  const categories = INVESTMENT_CATEGORIES.map((category) => {
    if (category === "fds") return { category, count: deposits.length, totals: depositTotals, realisedMinor: 0 }
    const inCategory = inKind(category)
    return { category, count: inCategory.filter((g) => g.totalUnitsScaled > 0).length, totals: groupsTotals(inCategory), realisedMinor: realisedTotalMinor(inCategory) }
  })
  const dates = groups.filter((g) => g.totalUnitsScaled > 0).map((g) => g.instrument.priceDate)
  const usable = (id: string | null | undefined) => (id && data.accounts.some((a) => a.id === id) ? id : null)
  const newestFirst = <T extends { createdAt: string }>(rows: readonly T[]) => [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const latestBuy = newestFirst(known).find((h) => h.accountId)
  const latestSale = newestFirst(sales).find((x) => x.accountId)
  return {
    today,
    groups,
    archived,
    deposits,
    archivedDeposits: depositItems.filter((d) => d.archivedAt),
    totals: addPortfolioTotals(groupsTotals(exactGroups), depositTotals),
    categories,
    pricesAsOf: dates.length > 0 ? dates.reduce((a, b) => (a > b ? a : b)) : null,
    realisedMinor: realisedTotalMinor(exactGroups),
    hasSales: sales.length > 0,
    accounts: data.accounts,
    defaultBuyAccountId: usable(latestBuy?.accountId),
    defaultSaleAccountId: usable(latestSale?.accountId) ?? usable(latestBuy?.accountId) ?? data.accounts[0]?.id ?? null,
    sips,
    sipTotals: sipTotals(sips),
  }
}

/** The SIPs tab's summary (14.8c). */
export function sipTotals(sips: readonly Pick<SipView, "status" | "amountMinor" | "investedMinor" | "valueMinor">[]): SipTotals {
  const running = sips.filter((s) => s.status === "running")
  return {
    activeCount: running.length,
    monthlyMinor: running.reduce((sum, s) => sum + s.amountMinor, 0),
    investedMinor: sips.reduce((sum, s) => sum + s.investedMinor, 0),
    valueMinor: sips.reduce((sum, s) => sum + (s.valueMinor ?? 0), 0),
  }
}
