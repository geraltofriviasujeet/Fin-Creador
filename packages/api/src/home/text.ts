import { DEFAULT_LOCALE, addDays, addMinor, ceilToWholeMinor, floorToWholeMinor, formatDayMonth, formatMoneyWhole, ratioToBasisPoints } from "@fin-creador/domain"
import type { HomeData } from "./view"

// What Safe to spend says, on the phone's Home and the web Overview alike, from the shared
// safeToSpend result, so both clients show the same words and figures. No arithmetic on
// money here: amounts are rounded with the domain's display helpers (down to spend, a
// shortfall or a bill up) and formatted with formatMoneyWhole. A total made of listed rows is
// the sum of the rows as rounded, so what is on screen adds up; the maths stays in paise.

export type HeroFigure = {
  label: string
  minor: number
  /** A small line under the figure: "before today's spending" once something is spent today. */
  caption?: string
}

export type HeroText = {
  title: "Safe to spend today"
  /** The big figure, already rounded down to whole units (never below 0). */
  amountMinor: number
  /** "a day, until 1 Dec", or with a limit "left of your ₹1,000 daily limit". */
  suffix: string
  /** The phone card's shorter suffix: "a day · until 1 Dec", or the limit wording. */
  cardSuffix: string
  /** Every line, in order (web Overview): "After you pay your bills, …", "₹3,300 left today", a shortfall; may be empty. */
  lines: string[]
  /** The lines the phone keeps on the card: a shortfall, left or over today, money lent today. */
  cardLines: string[]
  /** The lines the phone moves into the details sheet: the after-bills explanation, payday pending. */
  detailLines: string[]
  /** The shortfall (lines[0] and cardLines[0]) is shown as a warning. */
  short: boolean
  /** One quiet line under the spent bar, information only: the limit is more than money left after bills. */
  note: string | null
  /** The hero's figures: Money left with you, Bills, Goals (whole units). */
  figures: HeroFigure[]
  /** Spent today against the daily figure (0..1, may pass 1), or null when short. `text` is "₹1,200 spent today". */
  spentBar: { value: number; label: string; text: string } | null
  /** Everything above in one sentence, for screen readers. */
  label: string
  /** The phone card with a daily limit set (14.1); null without a limit. The web keeps `suffix` and `lines`. */
  limitCard: LimitCard | null
}

/**
 * The phone's limit card (tester feedback, 14.1: a big "₹0" read as "no money"). The big line is
 * "₹900 left of your ₹1,000 daily limit", "Limit reached" (no figure), or "₹120 over today's
 * limit" in the warning colour. Under the bar, always "Money left with you: ₹X": the counted
 * accounts' balances now (the same accounts as Safe to spend).
 */
export type LimitCard = {
  state: "left" | "reached" | "over"
  /** The big figure, whole units; null when the limit is reached (the words stand alone). */
  amountMinor: number | null
  /** After the figure ("left of your ₹1,000 daily limit", "over today's limit"), or "Limit reached". */
  text: string
  moneyLeftLine: string
  /** The card in one sentence, for screen readers. */
  label: string
}

/** The figures' names (13e PR 2; were At start of today, Bills due, For goals). */
export const FIGURE_LABELS = { moneyLeft: "Money left with you", bills: "Bills", goals: "Goals" } as const
/** Under Money left with you once something is spent today: the figure is the balance before today's spending (14.0a: was "at start of today"). */
export const SPENDING_CAPTION = "before today's spending"

/** Under the no-limit figure (owner, decisions log 2026-11-24 "Daily spend limit: final rule"). */
export const AFTER_BILLS_LINE = "After you pay your bills, you can spend this much each day."
/** "Includes ₹5,000 you lent today (not spending)": under "left today" on a day money was lent. */
export const lentTodayLine = (minor: number, currency: string) => `Includes ${money(up(minor, currency), currency)} you lent today (not spending)`

/** The safety note with a limit set. */
export const LIMIT_NOTE = "Your limit is more than you have left after bills"
/** The limit card's big text once today's limit is used up exactly (14.1). */
export const LIMIT_REACHED = "Limit reached"

const money = (minor: number, currency: string) => formatMoneyWhole(minor, { currency, locale: DEFAULT_LOCALE })
const down = (minor: number, currency: string) => floorToWholeMinor(Math.max(0, minor), currency)
const up = (minor: number, currency: string) => ceilToWholeMinor(Math.max(0, minor), currency)

/**
 * A bill as Coming up shows it: rounded up to a whole unit, so an amount to pay is never
 * understated. Bills due is the sum of these, so the rows and the total visibly add up.
 */
export function billDisplayMinor(bill: { amountMinor: number; currency: string }): number {
  return up(bill.amountMinor, bill.currency)
}

/** "Rent on 28 Nov leaves you ₹3,000 short in HDFC Savings", one per account that runs short. */
export function shortWarnings(home: Pick<HomeData, "safe" | "currency">): string[] {
  return home.safe.shortAccounts.map(
    (s) => `${s.bill.name} on ${formatDayMonth(s.bill.dueDate)} leaves you ${money(up(s.shortAfterBillMinor, home.currency), home.currency)} short in ${s.accountName}`,
  )
}

/** One sentence for screen readers: the parts joined with ". " (a part's own full stop dropped). */
const sentence = (parts: readonly string[]) => parts.map((p) => p.replace(/\.$/, "")).join(". ")

function bar(spentMinor: number, dailyMinor: number, shownDailyMinor: number, currency: string) {
  const bps = dailyMinor > 0 ? ratioToBasisPoints(spentMinor, dailyMinor) : null
  const spent = `${money(up(spentMinor, currency), currency)} spent today`
  return {
    value: bps === null ? (spentMinor > 0 ? 1 : 0) : bps / 10_000,
    label: `${spent} of ${money(shownDailyMinor, currency)}`,
    text: spent,
  }
}

/**
 * The Safe to spend card's words and figures (final rule, owner 2026-11-24).
 * With a limit: only "₹X left of your ₹Y daily limit" and the spent bar (no shortfall there),
 * a "₹Z over today's limit" line once today's spending passes it, and the safety note.
 * Without: (money left − bills) ÷ days left as "₹Y a day, until {date}", the after-bills line
 * and what is left today, or "₹X short before {date}" when the bills need more. "Left today"
 * is left out while nothing is spent or lent today: it would repeat the big figure.
 */
export function heroText(home: Pick<HomeData, "safe" | "currency" | "spentTodayMinor" | "limit">): HeroText {
  const { safe, currency, limit } = home
  const figures: HeroFigure[] = [
    // The start-of-day balance the maths uses; once something is spent today, say so.
    {
      label: FIGURE_LABELS.moneyLeft,
      minor: down(safe.moneyLeftMinor, currency),
      ...(home.spentTodayMinor > 0 ? { caption: SPENDING_CAPTION } : {}),
    },
    // The counted bills as each row shows them (exact total: safe.billsMinor).
    { label: FIGURE_LABELS.bills, minor: addMinor(...safe.bills.map(billDisplayMinor)) },
    { label: FIGURE_LABELS.goals, minor: up(safe.goalSavingMinor, currency) },
  ]
  const title = "Safe to spend today" as const

  if (limit) {
    const { dailyMinor, leftTodayMinor, spentTodayMinor } = limit.today
    const dailyShown = down(dailyMinor, currency)
    const amountMinor = down(leftTodayMinor, currency)
    const suffix = `left of your ${money(dailyShown, currency)} daily limit`
    const lines = leftTodayMinor < 0 ? [`${money(up(-leftTodayMinor, currency), currency)} over today's limit`] : []
    const note = limit.exceedsMoneyAfterBills ? LIMIT_NOTE : null
    const overMinor = leftTodayMinor < 0 ? up(-leftTodayMinor, currency) : 0
    const card: Omit<LimitCard, "moneyLeftLine" | "label"> =
      overMinor > 0
        ? { state: "over", amountMinor: overMinor, text: "over today's limit" }
        : amountMinor > 0
          ? { state: "left", amountMinor, text: suffix }
          : { state: "reached", amountMinor: null, text: LIMIT_REACHED }
    const moneyLeftLine = `${FIGURE_LABELS.moneyLeft}: ${money(down(safe.currentMinor, currency), currency)}`
    const cardSentence = card.amountMinor === null ? card.text : `${money(card.amountMinor, currency)} ${card.text}`
    const limitCard: LimitCard = {
      ...card,
      moneyLeftLine,
      label: sentence([`${title}: ${cardSentence}`, ...(note ? [note] : []), moneyLeftLine]),
    }
    return {
      title,
      amountMinor,
      suffix,
      cardSuffix: suffix,
      lines,
      cardLines: lines,
      detailLines: [],
      short: false,
      note,
      figures,
      spentBar: bar(spentTodayMinor, dailyMinor, dailyShown, currency),
      label: sentence([`${title}: ${money(amountMinor, currency)} ${suffix}`, ...lines, ...(note ? [note] : [])]),
      limitCard,
    }
  }

  // The day after the window: the next income date, or the 1st of next month.
  const until = formatDayMonth(addDays(safe.lastDay, 1))
  const accounts = [...new Set(safe.shortAccounts.map((s) => s.accountName))]
  const inAccounts = accounts.length > 0 ? ` in ${accounts.join(" and ")}` : ""
  const amountMinor = down(safe.dailyMinor, currency)
  const short = safe.shortMinor > 0
  const cardLines: string[] = []
  const detailLines: string[] = []
  if (short) {
    cardLines.push(`${money(up(safe.shortMinor, currency), currency)} short before ${until}${inAccounts}`)
  } else {
    detailLines.push(AFTER_BILLS_LINE)
    if (safe.leftTodayMinor < 0) cardLines.push(`${money(up(-safe.leftTodayMinor, currency), currency)} over today's figure`)
    else if (home.spentTodayMinor > 0 || safe.lentTodayMinor > 0) cardLines.push(`${money(down(safe.leftTodayMinor, currency), currency)} left today`)
    // Money lent today lowers what is left, but it isn't spending (not on the spent bar).
    if (safe.lentTodayMinor > 0) cardLines.push(lentTodayLine(safe.lentTodayMinor, currency))
  }
  if (safe.paydayPending) detailLines.push("Income due today isn't counted until you record it.")
  // The web shows them all: a shortfall first, else the explanation above what is left today.
  const lines = short ? [...cardLines, ...detailLines] : [detailLines[0]!, ...cardLines, ...detailLines.slice(1)]
  const suffix = `a day, until ${until}`
  return {
    title,
    amountMinor,
    suffix,
    cardSuffix: `a day · until ${until}`,
    lines,
    cardLines,
    detailLines,
    short,
    note: null,
    figures,
    spentBar: short ? null : bar(home.spentTodayMinor, safe.dailyMinor, amountMinor, currency),
    label: sentence([`${title}: ${money(amountMinor, currency)} ${suffix}`, ...lines]),
    limitCard: null,
  }
}
