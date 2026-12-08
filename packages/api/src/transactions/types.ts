import type { BankType, EntryType, IsoDate, LedgerEntry, PeriodTotals } from "@fin-creador/domain"
import type { PaymentModeValue } from "@fin-creador/schemas"

export type { EntryType }

/** An account as the Transactions screens need it (balance from account_balances). */
export type LedgerAccount = {
  id: string
  /** "card": a credit card (8b), offered only as the account an expense is paid from. */
  kind: "bank" | "cash" | "other" | "card"
  bankType: BankType | null
  label: string
  currency: string
  openingBalanceMinor: number
  openingBalanceDate: IsoDate
  inflowMinor: number
  outflowMinor: number
  archived: boolean
  /** Cards only: the credit limit, for the 80% / 100% warnings. */
  limitMinor?: number
}

/** Just enough to name an account in a list (loan accounts on loan-payment entries). */
export type AccountLabel = {
  id: string
  label: string
  archived: boolean
  /** A money-lent account (kind lent): its entries change only from Money lent. */
  lent?: boolean
  /** The Investments account (14.8b): its entries (buys and sells) change only from Investments. */
  investment?: boolean
}

/** An expense category or an income source. `icon` is the expense icon or the source type. */
export type LedgerCategory = {
  id: string
  kind: "expense" | "income"
  name: string
  icon: string
  archived: boolean
  /** Income sources only: pre-selected "Received into" account. */
  defaultAccountId: string | null
  /** Stable internal key of a keyed default (Membership, Subscription); groups recurring costs whatever the name. */
  key: CategoryKey | null
}

export type CategoryKey = "membership" | "subscription"

/** One version of an entry, as listed. */
export type LedgerItem = LedgerEntry & {
  note: string | null
  paymentMode: PaymentModeValue | null
  /** Raw database timestamp; never parsed (see PageCursor). */
  createdAt: string
  voidReason: string | null
}

export type TransactionsContext = {
  today: IsoDate
  currency: string
  timeZone: string
  /** Money accounts (bank, cash, other): pickers, balances, Total available. */
  accounts: LedgerAccount[]
  /** Liability accounts (loans, cards, borrowing) and lent accounts (`lent`), only to label the entries posted to them. */
  loanAccounts: AccountLabel[]
  /** Credit cards, offered only as "Paid from" for expenses (never in Total available or other pickers). */
  cardAccounts: LedgerAccount[]
  categories: LedgerCategory[]
  /** For fast entry: a new expense starts from the account of the latest expense. */
  lastExpenseAccountId: string | null
  /** The latest expense's category, shown first on the phone's Add (may be archived: check before use). */
  lastExpenseCategoryId: string | null
  /** Whether the person has any entry at all (empty state vs "nothing matches"). */
  hasEntries: boolean
}

export type TransactionTotals = PeriodTotals
