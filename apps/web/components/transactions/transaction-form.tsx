"use client"

import { useState } from "react"
import { type LedgerAccount, type LedgerCategory, type LedgerItem, balancesWithout, cardLimitWarning, previewDraft } from "@fin-creador/api"
import { AMOUNT_ERROR_MESSAGES, type IsoDate, minorToInputString, parseAmount, transferTargets } from "@fin-creador/domain"
import { PAYMENT_MODES, type PaymentModeValue } from "@fin-creador/schemas"
import { cn } from "cn"
import { AmountField } from "@/components/income/amount-field"
import { newRequestKey } from "@/components/income/format"
import { Button } from "@/components/ui/button"
import { DialogClose, SHEET_ACTIONS } from "@/components/ui/dialog"
import { FormMessage, SelectField, TextField } from "@/components/ui/field"
import { useSaveTransition } from "@/lib/use-save-transition"
import { fullDate, money, signedAmount } from "./display"
import { RepeatField, type RepeatValue } from "./repeat-field"

export type EntryType = LedgerItem["type"]

export type Draft = {
  type: EntryType
  amountMinor: number
  occurredOn: IsoDate
  accountId: string
  counterAccountId: string | null
  categoryId: string | null
  paymentMode: PaymentModeValue | null
  note: string | null
  /** Refunds only: the purchase it reverses ("Refund this"), else null. */
  refundOfId: string | null
  /** "Repeat this?" (adding income or an expense only); "once" otherwise. */
  repeat: RepeatValue
}

export type Prefill = Pick<LedgerItem, "amountMinor" | "currency" | "occurredOn" | "accountId" | "counterAccountId" | "categoryId" | "paymentMode" | "note">

/**
 * What a save returned. `after` (close the dialog, toast) runs only once the refreshed page is
 * on screen; a failed save without `after` keeps the dialog open with its error.
 */
export type SaveResult = ({ ok: true } | { ok: false; message: string; fieldErrors?: Record<string, string> }) & { after?: () => void }

const TYPES: { value: EntryType; label: string }[] = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
  { value: "refund", label: "Refund" },
]

type Props = {
  /** Add a new entry of this type, or edit an existing one (its type is fixed). */
  mode:
    | {
        kind: "add"
        type: EntryType
        /** Starting values, e.g. a recurring rule's occurrence being confirmed. */
        prefill?: Prefill
        /** Type and category are fixed (they come from a recurring rule). */
        locked?: boolean
        /** "Refund this": the purchase the refund reverses (type refund, fixed). */
        refundOf?: LedgerItem
      }
    | { kind: "edit"; entry: LedgerItem }
  accounts: LedgerAccount[]
  /** Credit cards: offered only as "Paid from" for an expense. */
  cardAccounts?: LedgerAccount[]
  categories: LedgerCategory[]
  /** Fast entry: a new expense starts from the account of the latest expense. */
  lastExpenseAccountId?: string | null
  today: IsoDate
  onTypeChange?: (type: EntryType) => void
  onSave: (draft: Draft, requestKey: string) => Promise<SaveResult>
}

export function TransactionForm({ mode, accounts: moneyAccounts, cardAccounts = [], categories, lastExpenseAccountId, today, onTypeChange, onSave }: Props) {
  const editing = mode.kind === "edit" ? mode.entry : null
  // Every account the form may meet; pickers below choose which ones each field offers.
  const accounts = [...moneyAccounts, ...cardAccounts]
  const locked = mode.kind === "add" && Boolean(mode.locked)
  const refundOf = mode.kind === "add" ? (mode.refundOf ?? null) : null
  const start: Prefill | null = editing ?? (mode.kind === "add" ? (mode.prefill ?? null) : null)
  const [type, setType] = useState<EntryType>(editing?.type ?? (mode.kind === "add" ? mode.type : "expense"))
  // One key per opened form; a retry after a failure reuses it, so the entry is saved once.
  const [requestKey] = useState(newRequestKey)
  const [pending, save] = useSaveTransition()
  const [formError, setFormError] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const [amount, setAmount] = useState(start ? minorToInputString(start.amountMinor, start.currency) : "")
  const [categoryId, setCategoryId] = useState(start?.categoryId ?? "")
  const [occurredOn, setOccurredOn] = useState(start && start.occurredOn <= today ? start.occurredOn : today)
  // Fast entry: a new expense starts from the account used for the last expense, if still active.
  const lastExpenseAccount = accounts.find((a) => a.id === lastExpenseAccountId && !a.archived)?.id
  const [accountId, setAccountId] = useState(
    start?.accountId ?? (type === "expense" && lastExpenseAccount ? lastExpenseAccount : "")
  )
  const [counterAccountId, setCounterAccountId] = useState(start?.counterAccountId ?? "")
  const [paymentMode, setPaymentMode] = useState<string>(start?.paymentMode ?? "")
  const [note, setNote] = useState(start?.note ?? "")
  const [repeat, setRepeat] = useState<RepeatValue>("once")
  // Only a fresh income or expense can repeat (not an edit, a recurring confirm or a refund).
  const canRepeat = mode.kind === "add" && !locked && !refundOf && (type === "income" || type === "expense")

  // Archived accounts and categories can't be chosen for new entries; an edit may keep the
  // one it already has.
  const usable = (a: LedgerAccount) => !a.archived || a.id === editing?.accountId || a.id === editing?.counterAccountId
  const usableAccounts = moneyAccounts.filter(usable)
  // A card is offered only as the account an expense is paid from, or a refund comes back to.
  const paidFromAccounts = type === "expense" || type === "refund" ? [...usableAccounts, ...cardAccounts.filter(usable)] : usableAccounts
  // A refund takes an expense category (it lowers that category's spending).
  const categoryKind = type === "refund" ? "expense" : type
  const kindCategories = categories.filter((c) => c.kind === categoryKind && (!c.archived || c.id === editing?.categoryId))
  const account = accounts.find((a) => a.id === accountId)
  const counter = accounts.find((a) => a.id === counterAccountId)
  const currency = account?.currency ?? "INR"

  const parsed = parseAmount(amount, currency)
  const { moves, goesNegative, beforeOpening } = previewDraft({
    type,
    amountMinor: parsed.ok ? parsed.minor : null,
    occurredOn,
    account,
    counter,
    balances: balancesWithout(accounts, editing),
  })

  const limitWarning = cardLimitWarning(moves.find((m) => m.account.kind === "card"))

  const noun = type === "income" ? "income" : type
  const accountLabel = type === "income" ? "Received into" : type === "transfer" ? "From" : type === "refund" ? "Refunded to" : "Paid from"

  function validate(): Draft | null {
    const next: Record<string, string> = {}
    if (!parsed.ok) next.amount = AMOUNT_ERROR_MESSAGES[parsed.error]
    if (type !== "transfer" && !categoryId) next.categoryId = type === "income" ? "Choose a source" : "Choose a category"
    if (!occurredOn) next.occurredOn = "Choose a date"
    else if (occurredOn > today) next.occurredOn = "The date can't be in the future"
    else if (occurredOn < "1970-01-01") next.occurredOn = "Choose a later date"
    if (!accountId) next.accountId = type === "income" ? "Choose where it was received" : "Choose an account"
    else if (account?.kind === "card" && type !== "expense" && type !== "refund") next.accountId = "A card only takes purchases and refunds"
    if (type === "transfer") {
      if (!counterAccountId) next.counterAccountId = "Choose an account"
      else if (counterAccountId === accountId) next.counterAccountId = "Choose a different account"
      else if (counter && account && counter.currency !== account.currency) next.counterAccountId = "Both accounts need the same currency"
    }
    if (note.length > 280) next.note = "Keep the note under 280 characters"
    setErrors(next)
    if (Object.keys(next).length > 0 || !parsed.ok) {
      setFormError("Please fix the highlighted fields.")
      return null
    }
    const draft: Draft = {
      type,
      amountMinor: parsed.minor,
      occurredOn,
      accountId,
      counterAccountId: type === "transfer" ? counterAccountId : null,
      categoryId: type === "transfer" ? null : categoryId,
      paymentMode: type === "expense" && account?.kind === "bank" && paymentMode ? (paymentMode as PaymentModeValue) : null,
      note: note.trim() || null,
      refundOfId: type === "refund" ? (refundOf?.id ?? null) : null,
      repeat: canRepeat ? repeat : "once",
    }
    if (
      editing &&
      draft.amountMinor === editing.amountMinor &&
      draft.occurredOn === editing.occurredOn &&
      draft.accountId === editing.accountId &&
      draft.counterAccountId === editing.counterAccountId &&
      draft.categoryId === editing.categoryId &&
      draft.paymentMode === editing.paymentMode &&
      draft.note === editing.note
    ) {
      setFormError("Nothing has changed yet.")
      return null
    }
    return draft
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending) return // a second click while saving does nothing
    setFormError(null)
    const draft = validate()
    if (!draft) return
    save(async () => {
      const result = await onSave(draft, requestKey)
      return () => {
        if (!result.ok) {
          setFormError(result.message)
          setErrors(result.fieldErrors ?? {})
        }
        result.after?.()
      }
    })
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <div role="radiogroup" aria-label="Type" className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1 md:grid-cols-4">
        {TYPES.map((t) => {
          const checked = t.value === type
          return (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={(Boolean(editing) || locked || Boolean(refundOf)) && !checked}
              onClick={() => {
                setType(t.value)
                setErrors({})
                setFormError(null)
                setCategoryId("")
                onTypeChange?.(t.value)
              }}
              className={cn(
                "flex h-[44px] items-center justify-center rounded-lg text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed md:h-11",
                checked ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-ink"
              )}
            >
              {t.label}
            </button>
          )
        })}
      </div>
      {editing && (
        <p className="-mt-2 text-xs text-muted-foreground">
          The type can&apos;t change. To turn this into another type, void it and add a new entry.
        </p>
      )}

      {formError && <FormMessage tone="error">{formError}</FormMessage>}

      {refundOf && (
        <FormMessage tone="info">
          Refund of {refundOf.note ?? "a purchase"} ({signedAmount(refundOf)} on {fullDate(refundOf.occurredOn)}). Change the amount for a part refund.
        </FormMessage>
      )}
      {editing?.type === "refund" && editing.refundOfId && (
        <p className="-mt-2 text-xs text-muted-foreground">Linked to the purchase it refunds. The link stays when you save.</p>
      )}
      {type === "refund" && !refundOf && !editing && (
        <p className="-mt-2 text-xs text-muted-foreground">
          Money back for a purchase: it lowers the category&apos;s spending and isn&apos;t income. To link it to the purchase, use Refund this on that expense.
        </p>
      )}

      <AmountField
        name="amount"
        label="Amount"
        currency={currency}
        defaultValue={amount}
        error={errors.amount}
        autoFocus={!editing}
        onChange={setAmount}
      />

      <div className="grid items-start gap-5 md:grid-cols-2">
        {type === "transfer" ? (
          <AccountSelect
            name="accountId"
            label="From"
            accounts={usableAccounts}
            value={accountId}
            onChange={(id) => {
              setAccountId(id)
              // "To" offers only the same currency: a choice the new "from" rules out is cleared.
              if (counterAccountId && !transferTargets(usableAccounts, id).some((a) => a.id === counterAccountId)) setCounterAccountId("")
            }}
            error={errors.accountId}
          />
        ) : (
          <SelectField
            name="categoryId"
            label={type === "income" ? "Source" : "Category"}
            value={categoryId}
            error={errors.categoryId}
            disabled={locked}
            hint={locked ? "Set by the recurring rule." : undefined}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">{type === "income" ? "Choose a source" : "Choose a category"}</option>
            {kindCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived ? " (archived)" : ""}
              </option>
            ))}
          </SelectField>
        )}
        <TextField
          name="occurredOn"
          type="date"
          label="Date"
          max={today}
          value={occurredOn}
          onChange={(e) => setOccurredOn(e.target.value)}
          error={errors.occurredOn}
        />
      </div>

      <div className="grid items-start gap-5 md:grid-cols-2">
        {type === "transfer" ? (
          <AccountSelect
            name="counterAccountId"
            label="To"
            accounts={transferTargets(usableAccounts, accountId)}
            value={counterAccountId}
            onChange={setCounterAccountId}
            error={errors.counterAccountId}
          />
        ) : (
          <AccountSelect
            name="accountId"
            label={accountLabel}
            accounts={paidFromAccounts}
            value={accountId}
            onChange={setAccountId}
            error={errors.accountId}
          />
        )}
        {type === "expense" && account?.kind === "bank" && (
          <SelectField
            name="paymentMode"
            label="Payment mode (optional)"
            value={paymentMode}
            onChange={(e) => setPaymentMode(e.target.value)}
            hint="A label only. The account above is what changes."
          >
            <option value="">Not specified</option>
            {PAYMENT_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </SelectField>
        )}
      </div>

      {beforeOpening.map((a) => (
        <FormMessage key={a.id} tone="info">
          {type === "transfer" ? "This transfer" : `This ${noun}`} is before the opening balance date of {a.label} (
          {fullDate(a.openingBalanceDate)}), so it doesn&apos;t change that balance
          {type === "transfer"
            ? "."
            : `. It still counts as ${type === "expense" ? "an expense" : type === "refund" ? "a refund" : "income"} on ${fullDate(occurredOn)}.`}
        </FormMessage>
      ))}

      {moves.length > 0 && (
        <div className="grid gap-1 rounded-xl bg-canvas px-3 py-2.5 text-xs text-muted-foreground" aria-live="polite">
          {moves.map((m) =>
            m.account.kind === "card" ? (
              <p key={m.account.id} className="tabular-nums">
                <span className="font-semibold text-ink">{m.account.label}</span>: {cardPosition(m.before, m.account.currency)} →{" "}
                <span className="font-semibold text-ink">{cardPosition(m.after, m.account.currency)}</span>
              </p>
            ) : (
              <p key={m.account.id} className="tabular-nums">
                <span className="font-semibold text-ink">{m.account.label}</span>: {money(m.before, m.account.currency)} →{" "}
                <span className={cn("font-semibold", m.after < 0 ? "text-danger" : "text-ink")}>{money(m.after, m.account.currency)}</span>
              </p>
            ),
          )}
          {type === "transfer" && <p>A transfer moves money between your accounts. It isn&apos;t income or an expense.</p>}
        </div>
      )}

      {limitWarning && <FormMessage tone="info">{limitWarning} You can still save it.</FormMessage>}

      {goesNegative && (
        <FormMessage tone="info">
          This takes {goesNegative.account.label} below zero. Check the amount, or record the cash you received first. You can
          still save it.
        </FormMessage>
      )}

      <TextField
        name="note"
        label="Note"
        placeholder={type === "transfer" ? "e.g. ATM withdrawal" : "What was this for?"}
        maxLength={280}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={errors.note}
      />

      {canRepeat && <RepeatField value={repeat} onChange={setRepeat} occurredOn={occurredOn} today={today} error={errors.repeat} />}

      <div className={`mt-2 flex justify-end gap-3 ${SHEET_ACTIONS}`}>
        <DialogClose render={<Button type="button" variant="secondary" size="lg" />}>Cancel</DialogClose>
        <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : editing ? "Save changes" : `Save ${noun}`}
        </Button>
      </div>
    </form>
  )
}

/** A card's balance as words: "owed ₹500", or "in credit ₹200" after refunds larger than what was owed. */
const cardPosition = (balanceMinor: number, currency: string) =>
  balanceMinor > 0 ? `in credit ${money(balanceMinor, currency)}` : `owed ${money(-balanceMinor, currency)}`

function AccountSelect({
  name,
  label,
  accounts,
  value,
  onChange,
  error,
}: {
  name: string
  label: string
  accounts: LedgerAccount[]
  value: string
  onChange: (id: string) => void
  error?: string
}) {
  return (
    <SelectField name={name} label={label} value={value} error={error} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose an account</option>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.label}
        </option>
      ))}
    </SelectField>
  )
}
