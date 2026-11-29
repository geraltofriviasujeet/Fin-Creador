import { formatMoney } from "@fin-creador/domain"
import { NO_DIGITS, REASON_DIGITS, lendShortfallMessage } from "@fin-creador/schemas"
import { type LedgerErrorLike, type LedgerMessage, ledgerErrorMessage } from "../ledger-errors"

// Database errors from Money lent (migration 20261129120000_money_lent.sql) as messages for
// web and mobile. Raw database messages are never shown.

export type LendingErrorContext = {
  currency?: string
  accountName?: string
  /** The date input on the current form. */
  dateField?: "lentOn" | "receivedOn"
}

export type LendingMessage = LedgerMessage & {
  /** FC035: the account is short by this much; the person may "Lend anyway". */
  shortfallMinor?: number
}

const BY_CODE: Record<string, LedgerMessage> = {
  FC038: { message: "Choose a bank, cash or other account.", field: "accountId" },
  FC041: { message: "Choose today or a later date.", field: "expectedOn" },
  FC051: { message: "The return date can't be before you lent the money.", field: "expectedOn" },
  FC068: { message: "This changes only from Money lent on Loans & Liabilities." },
  FC071: { message: "Nothing is owed on this any more." },
  FC072: { message: "Money has come back on this, or it's marked \"won't get it back\". Undo those first, then remove it." },
  FC073: { message: "This is marked \"won't get it back\". Undo that first." },
}

const detailMinor = (error: { details?: string | null } | null | undefined): number | null => {
  const n = Number(error?.details)
  return error?.details !== null && error?.details !== undefined && Number.isSafeInteger(n) ? n : null
}

export function lendingErrorMessage(error: (LedgerErrorLike & { details?: string | null }) | null | undefined, ctx: LendingErrorContext = {}): LendingMessage {
  const code = error?.code
  const money = (minor: number) => (ctx.currency ? formatMoney(minor, { currency: ctx.currency }) : null)
  if (code === "FC035") {
    const short = detailMinor(error)
    if (short !== null && short > 0 && ctx.currency) {
      return { message: lendShortfallMessage(short, ctx.accountName ?? "this account", ctx.currency), field: "accountId", shortfallMinor: short }
    }
    return { message: "This account doesn't have enough money to lend this.", field: "accountId" }
  }
  if (code === "FC069") {
    const owed = detailMinor(error)
    return { message: owed !== null && money(owed) ? `That's more than is still owed (${money(owed)})` : "That's more than is still owed", field: "amount" }
  }
  if (code === "FC070") {
    const back = detailMinor(error)
    return { message: back !== null && money(back) ? `Enter at least what has come back (${money(back)})` : "Enter at least what has come back", field: "amount" }
  }
  if (code === "FC074") {
    return ctx.dateField === "lentOn"
      ? { message: "That's after money came back.", field: "lentOn" }
      : { message: "That date is before you lent the money.", field: ctx.dateField ?? "receivedOn" }
  }
  if (code === "FC039") return { message: "That date is before this account's opening balance.", field: ctx.dateField ?? "receivedOn" }
  if (code && BY_CODE[code]) return BY_CODE[code]
  if (code === "23514") {
    const text = error?.message ?? ""
    if (text.includes("lendings_person")) return { message: NO_DIGITS, field: "person" }
    if (text.includes("lendings_note")) return { message: REASON_DIGITS, field: "note" }
  }
  if (code === "FC003") return ledgerErrorMessage(error, { dateField: ctx.dateField ?? "receivedOn" })
  return ledgerErrorMessage(error)
}
