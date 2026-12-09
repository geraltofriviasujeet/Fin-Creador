import { type TodayOk, type UserClient, userToday } from "../income/client"
import type { Database } from "../database.types"
import { type FdCompounding, MONEY_ACCOUNT_KINDS } from "@fin-creador/domain"
import { SIP_COLUMNS, toSipRow, toSipSkip } from "./sips"
import type { Instrument, InstrumentKind, InvestmentsData } from "./view"

// Loads what the Investments page and the Overview card need, as the signed-in user (RLS:
// only their own records; instruments are shared and read-only), and searches instruments.

export type InvestmentsDataLoad = { ok: true; data: InvestmentsData } | { ok: false; reason: "unauthenticated" | "unavailable" }

type InstrumentRow = Pick<
  Database["public"]["Tables"]["instruments"]["Row"],
  "id" | "source" | "source_code" | "kind" | "isin" | "symbol" | "name" | "last_price_scaled" | "price_date"
> &
  Partial<Pick<Database["public"]["Tables"]["instruments"]["Row"], "fund_house" | "scheme_category" | "plan" | "payout">>

const INSTRUMENT_COLUMNS = "id, source, source_code, kind, isin, symbol, name, last_price_scaled, price_date, fund_house, scheme_category, plan, payout"

export function toInstrument(row: InstrumentRow): Instrument {
  return {
    id: row.id,
    source: row.source === "amfi" ? "amfi" : "bse",
    sourceCode: row.source_code,
    kind: (["share", "etf", "fund"].includes(row.kind) ? row.kind : "share") as InstrumentKind,
    isin: row.isin,
    symbol: row.symbol,
    name: row.name,
    lastPriceScaled: row.last_price_scaled,
    priceDate: row.price_date,
    fundHouse: row.fund_house ?? null,
    category: row.scheme_category ?? null,
    plan: row.plan === "direct" || row.plan === "regular" ? row.plan : null,
    payout: row.payout === "growth" || row.payout === "idcw" ? row.payout : null,
  }
}

/**
 * `accounts: false` (net worth, the Overview card) skips the "Paid from" / "Received in" accounts
 * and their balances; `accounts` is then empty. `day`: today already read by the screen.
 */
export async function loadInvestmentsData(
  supabase: UserClient,
  { accounts: withAccounts = true, day: known }: { accounts?: boolean; day?: TodayOk } = {},
): Promise<InvestmentsDataLoad> {
  const day = known ?? (await userToday(supabase))
  if (!day.ok) return day
  const [{ data, error }, sales, deposits, accounts, balances, sips, skips] = await Promise.all([
    supabase
      .from("investments")
      .select(`id, instrument_id, units_scaled, buy_price_scaled, buy_date, isin_at_entry, archived_at, created_at, account_id, sip_id, sip_date, instruments (${INSTRUMENT_COLUMNS})`),
    supabase
      .from("investment_sales")
      .select(`id, instrument_id, units_scaled, price_scaled, sold_on, account_id, created_at, instruments (${INSTRUMENT_COLUMNS})`),
    supabase
      .from("fixed_deposits")
      .select("id, bank, label, principal_minor, rate_bps, compounding, start_date, maturity_date, archived_at, created_at"),
    // "Paid from" and "Received in" (14.8b): investments are in INR.
    withAccounts
      ? supabase
          .from("accounts")
          .select("id, name, currency, opening_balance_minor, opening_balance_date")
          .in("kind", [...MONEY_ACCOUNT_KINDS])
          .eq("currency", "INR")
          .is("archived_at", null)
          .order("created_at")
      : { data: [], error: null },
    withAccounts ? supabase.from("account_balances").select("account_id, inflow_minor, outflow_minor") : { data: [], error: null },
    // SIPs (14.8c), with the fund's details for one whose purchases are all gone.
    supabase.from("investment_sips").select(`${SIP_COLUMNS}, instruments (${INSTRUMENT_COLUMNS})`),
    supabase.from("investment_sip_skips").select("id, sip_id, occurrence_date, reason"),
  ])
  if (error || !data || sales.error || !sales.data || deposits.error || !deposits.data || accounts.error || balances.error || sips.error || !sips.data || skips.error || !skips.data) {
    return { ok: false, reason: "unavailable" }
  }
  const instruments = new Map<string, Instrument>()
  for (const row of [...data, ...sales.data, ...sips.data]) if (row.instruments) instruments.set(row.instrument_id, toInstrument(row.instruments))
  const sums = new Map(balances.data.map((b) => [b.account_id, b]))
  return {
    ok: true,
    data: {
      today: day.today,
      instruments,
      deposits: deposits.data.map((d) => ({
        id: d.id,
        bank: d.bank,
        label: d.label,
        principalMinor: d.principal_minor,
        rateBps: d.rate_bps,
        compounding: d.compounding as FdCompounding,
        startDate: d.start_date,
        maturityDate: d.maturity_date,
        archivedAt: d.archived_at,
        createdAt: d.created_at,
      })),
      holdings: data.map((h) => ({
        id: h.id,
        instrumentId: h.instrument_id,
        unitsScaled: h.units_scaled,
        buyPriceScaled: h.buy_price_scaled,
        buyDate: h.buy_date,
        isinAtEntry: h.isin_at_entry,
        archivedAt: h.archived_at,
        createdAt: h.created_at,
        accountId: h.account_id,
        sipId: h.sip_id,
        sipDate: h.sip_date,
      })),
      sales: sales.data.map((x) => ({
        id: x.id,
        instrumentId: x.instrument_id,
        unitsScaled: x.units_scaled,
        priceScaled: x.price_scaled,
        soldOn: x.sold_on,
        accountId: x.account_id,
        createdAt: x.created_at,
      })),
      sipData: {
        sips: sips.data.map(toSipRow),
        skips: skips.data.map(toSipSkip),
        recorded: data.flatMap((h) => (h.sip_id && h.sip_date ? [{ sipId: h.sip_id, sipDate: h.sip_date }] : [])),
      },
      accounts: accounts.data.map((a) => ({
        id: a.id,
        name: a.name,
        currency: a.currency,
        balanceMinor: a.opening_balance_minor + (sums.get(a.id)?.inflow_minor ?? 0) - (sums.get(a.id)?.outflow_minor ?? 0),
        openingBalanceDate: a.opening_balance_date,
      })),
    },
  }
}

export const SEARCH_MIN_LENGTH = 2
export const SEARCH_MAX_LENGTH = 100

export type InstrumentSearch = { ok: true; results: Instrument[] } | { ok: false; message: string }

const SEARCH_RESULTS = 20

/**
 * Funds and shares by name words, ticker, code or ISIN (search_instruments: prices at most
 * 30 days old, at most 20 results). With `kind` (the Shares, Mutual funds or ETFs tab) only
 * that kind is returned: the database's 50 best matches, filtered here. A query under 2
 * characters returns nothing.
 */
export async function searchInstruments(supabase: UserClient, query: string, kind?: InstrumentKind): Promise<InstrumentSearch> {
  const q = query.trim().slice(0, SEARCH_MAX_LENGTH)
  if (q.length < SEARCH_MIN_LENGTH) return { ok: true, results: [] }
  const { data, error } = await supabase.rpc("search_instruments", { p_query: q, p_limit: kind ? 50 : SEARCH_RESULTS })
  if (error || !Array.isArray(data)) return { ok: false, message: "We couldn't search right now. Check your connection and try again." }
  const results = data.map(toInstrument).filter((i) => !kind || i.kind === kind)
  return { ok: true, results: results.slice(0, SEARCH_RESULTS) }
}

/**
 * The SIP fund search (14.8c): AMFI schemes that can be bought by SIP (open-ended, not an ETF or
 * FMP; closed-ended and interval schemes are left out), by name words, fund house, scheme code
 * or ISIN. A query under 2 characters returns nothing.
 */
export async function searchSipFunds(supabase: UserClient, query: string): Promise<InstrumentSearch> {
  const q = query.trim().slice(0, SEARCH_MAX_LENGTH)
  if (q.length < SEARCH_MIN_LENGTH) return { ok: true, results: [] }
  const { data, error } = await supabase.rpc("search_sip_funds", { p_query: q, p_limit: SEARCH_RESULTS })
  if (error || !Array.isArray(data)) return { ok: false, message: "We couldn't search right now. Check your connection and try again." }
  return { ok: true, results: data.map(toInstrument) }
}
