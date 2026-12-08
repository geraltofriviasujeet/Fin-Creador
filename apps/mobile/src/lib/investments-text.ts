import {
  type DepositItem,
  type HoldingGroup,
  type HoldingItem,
  type Instrument,
  type InstrumentKind,
  type InvestmentCategory,
  type InvestmentsView,
  CATEGORY_OF_KIND,
  fullDate,
  money,
} from "@fin-creador/api";
import { formatMoney, formatMoneyWhole, formatUnits } from "@fin-creador/domain";

// Words and figures for Investments on the phone (Sprint 13c PR 6), the web page's wording
// (apps/web/components/investments). Figures come from the shared view; nothing here works one
// out. No Intl (Hermes): percentages are written with integer arithmetic. A price is never
// called live: it always shows its date.

/** The type tabs, and "sips" (14.8c): every SIP, set up from there on any fund. */
export type InvestmentTab = "all" | InvestmentCategory | "sips";

/** The switch: short labels on the phone. */
export const INVESTMENT_TABS: readonly { value: InvestmentTab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "shares", label: "Shares" },
  { value: "funds", label: "MFs" },
  { value: "etfs", label: "ETFs" },
  { value: "fds", label: "FDs" },
  { value: "sips", label: "SIPs" },
];

/** Section titles and the Plan card's lines (the web's names). */
export const CATEGORY_LABEL: Record<InvestmentCategory, string> = { shares: "Shares", funds: "Mutual funds", etfs: "ETFs", fds: "Fixed deposits" };

export const KIND_LABEL: Record<InstrumentKind, string> = { share: "Share", etf: "ETF", fund: "Fund" };

/** Where the price comes from: "BSE close" or "NAV". */
export const priceLabel = (source: Instrument["source"]) => (source === "amfi" ? "NAV" : "BSE close");

export const PRICES_NOTE = "Prices are the previous close from BSE and AMFI, for tracking only, not investment advice.";
export const NOT_IN_TOTAL = "Not included in Total available";
export const FD_NOTE = "Fixed deposits are valued as of today, before tax and TDS.";

/** What each tab adds and says when empty (the web's words). */
export const TAB_TEXT: Record<InvestmentTab, { add: string; empty: string; hint: string; kind?: InstrumentKind }> = {
  all: { add: "Add holding", empty: "Track your first investment", hint: "Search a share, mutual fund or ETF and enter what you bought, or add a fixed deposit." },
  shares: { kind: "share", add: "Add share", empty: "No shares yet", hint: "Search a share by name, ticker, BSE scrip code or ISIN, then enter your units and buy price." },
  funds: { kind: "fund", add: "Add mutual fund", empty: "No mutual funds yet", hint: "Search a fund by scheme name, AMFI scheme code or ISIN, then enter your units and buy price." },
  etfs: { kind: "etf", add: "Add ETF", empty: "No ETFs yet", hint: "Search an ETF by name, ticker, BSE scrip code or ISIN, then enter your units and buy price." },
  fds: { add: "Add fixed deposit", empty: "No fixed deposits yet", hint: "Enter the bank, principal, rate and dates to see the maturity value and what it is worth today." },
  sips: {
    add: "Set up SIP",
    empty: "No SIPs yet",
    hint: "Search any mutual fund that takes SIPs, then choose the amount, day and account. You don't need to hold the fund yet: it appears in your holdings when you record the first instalment.",
  },
};

/** 1429 → "14.29%", -50 → "-0.5%", signed +; a figure under 0.01% has no sign (as the web). No Intl. */
export function percentText(bps: number, { signed = false }: { signed?: boolean } = {}): string {
  const abs = Math.abs(bps);
  const fraction = String(abs % 100).padStart(2, "0").replace(/0+$/, "");
  const body = `${Math.floor(abs / 100)}${fraction ? `.${fraction}` : ""}%`;
  const sign = abs === 0 ? "" : bps < 0 ? "-" : signed ? "+" : "";
  return `${sign}${body}`;
}

export type ProfitTone = "up" | "down" | "flat";

/** "+₹5,000 (+14.29%)" with the word for screen readers, so the meaning never rests on colour. */
export function profitText(minor: number, bps: number | null): { text: string; word: string; tone: ProfitTone } {
  const amount = formatMoney(minor, { currency: "INR", signed: true });
  const word = minor > 0 ? "Profit" : minor < 0 ? "Loss" : "No profit or loss";
  return { text: bps === null ? amount : `${amount} (${percentText(bps, { signed: true })})`, word, tone: minor > 0 ? "up" : minor < 0 ? "down" : "flat" };
}

/** "Prices as of 28 Nov 2026", or "No prices yet". */
export const pricesAsOfText = (date: string | null) => (date ? `Prices as of ${fullDate(date)}` : "No prices yet");

/** "NAV ₹28.7924 on 28 Nov 2026" or "BSE close ₹1,250.50 on 28 Nov 2026": a price always with its date. */
export function priceLine(i: Pick<Instrument, "source" | "lastPriceScaled" | "priceDate">, format: (scaled: number) => string): string {
  return `${priceLabel(i.source)} ${format(i.lastPriceScaled)} on ${fullDate(i.priceDate)}`;
}

/** The badges a group can carry, in words: an old or stale price (with its date), a changed identifier. */
export function groupBadges(group: Pick<HoldingGroup, "priceAge" | "identifierChanged" | "instrument">): { label: string; tone: "caution" | "danger" }[] {
  const date = fullDate(group.instrument.priceDate);
  const out: { label: string; tone: "caution" | "danger" }[] = [];
  if (group.priceAge === "old") out.push({ label: `Old price · ${date}`, tone: "caution" });
  if (group.priceAge === "stale") out.push({ label: `Stale, over 30 days · ${date}`, tone: "danger" });
  if (group.identifierChanged) out.push({ label: "Identifier changed, check your units", tone: "danger" });
  return out;
}

/** "10 units bought 15 Jan 2026": names a record in labels and confirm sheets. */
export const recordName = (item: Pick<HoldingItem, "unitsScaled" | "buyDate">) =>
  `${formatUnits(item.unitsScaled)} ${item.unitsScaled === 10_000 ? "unit" : "units"} bought ${fullDate(item.buyDate)}`;

/** "Emergency fund, ₹1,00,000 from 15 Jan 2026": names a deposit in labels and confirm sheets. */
export const depositName = (d: Pick<DepositItem, "label" | "bank" | "principalMinor" | "startDate">) => `${d.label ?? d.bank}, ${money(d.principalMinor, "INR")} from ${fullDate(d.startDate)}`;

/** The holdings a tab shows, grouped by type (All: shares, mutual funds, ETFs, in that order). */
export function holdingSections(view: Pick<InvestmentsView, "groups">, tab: InvestmentTab): { category: InvestmentCategory; groups: HoldingGroup[] }[] {
  const categories: InvestmentCategory[] = tab === "all" ? ["shares", "funds", "etfs"] : tab === "fds" || tab === "sips" ? [] : [tab];
  return categories
    .map((category) => ({ category, groups: view.groups.filter((g) => CATEGORY_OF_KIND[g.instrument.kind] === category) }))
    .filter((s) => s.groups.length > 0);
}

/** The archived records a tab shows (deposits on All and FDs; holdings of the tab's kind). */
export function archivedFor(view: Pick<InvestmentsView, "archived" | "archivedDeposits">, tab: InvestmentTab) {
  return {
    holdings: tab === "fds" || tab === "sips" ? [] : view.archived.filter((h) => tab === "all" || CATEGORY_OF_KIND[h.instrument.kind] === tab),
    deposits: tab === "all" || tab === "fds" ? view.archivedDeposits : [],
  };
}

/** "120 days left", "1 day left" or "Matured". */
export const daysLeftText = (d: Pick<DepositItem, "figures">) =>
  d.figures.matured ? "Matured" : `${d.figures.daysLeft} ${d.figures.daysLeft === 1 ? "day" : "days"} left`;

/** A value headline (Current value, Worth today) to the nearest rupee; the details keep their paise. */
export function valueHeadline(minor: number): string {
  return formatMoneyWhole(minor, { currency: "INR" });
}
