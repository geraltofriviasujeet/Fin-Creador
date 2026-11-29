"use client"

import type * as React from "react"
import { useState } from "react"
import { type Lending, type LentReceipt, newRequestKey } from "@fin-creador/api"
import { minorToGroupedInputString, parseAmount, regroupAmountInput, shortfallMinor } from "@fin-creador/domain"
import { LENDING_NOTE_MAX, LENDING_PERSON_MAX, type PayingAccount, lendShortfallMessage } from "@fin-creador/schemas"
import { editLendingAction, editLentReceiptAction, lendMoneyAction, receiveLentMoneyAction } from "@/app/(app)/loans-liabilities/actions"
import { AccountPicker, Footer, NoAccounts, Scroll, ShortfallWarning, useSubmit } from "@/components/cards/forms"
import { currencySymbol } from "@/components/income/format"
import { inWords } from "@/components/loans/display"
import { money } from "@/components/transactions/display"
import { Button } from "@/components/ui/button"
import { FormMessage, TextField } from "@/components/ui/field"

// Money lent forms (web): lend money, edit a lending, record money received (or correct it).
// Every check is repeated by the shared schemas on the server (packages/schemas lending-forms)
// and again by the database. Lending lowers the account it came from (not an expense); money
// back raises the account it goes into (not income). Names only: never digits.

const LEND_HINT = "Choose another account, or lend anyway if you will add money first."

/** Who it was lent to: first on Lend money and Edit. */
function PersonField({ value, error, onChange }: { value: string; error?: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) {
  return <TextField name="person" label="Lent to" hint="A name only, no numbers" autoComplete="off" maxLength={LENDING_PERSON_MAX} value={value} error={error} onChange={onChange} />
}

/** The expected return date and the note: last on Lend money and Edit (the phone's order too). */
function ReturnFields({
  values,
  set,
  errors,
  minExpected,
}: {
  values: { expectedOn: string; note: string }
  set: (name: "expectedOn" | "note") => (e: React.ChangeEvent<HTMLInputElement>) => void
  errors: Record<string, string>
  minExpected: string
}) {
  return (
    <>
      <TextField
        name="expectedOn"
        type="date"
        label="Expected back (optional)"
        min={minExpected}
        value={values.expectedOn}
        error={errors.expectedOn}
        hint={inWords(values.expectedOn) ?? "We remind you the day before, on the day and once it's overdue."}
        onChange={set("expectedOn")}
      />
      <TextField name="note" label="Note (optional)" autoComplete="off" maxLength={LENDING_NOTE_MAX} value={values.note} error={errors.note} onChange={set("note")} />
    </>
  )
}

/** Lend money: who, how much, from which account, when, and when you expect it back. */
export function LendForm({ accounts, today, currency, onDone }: { accounts: readonly PayingAccount[]; today: string; currency: string; onDone: () => void }) {
  const [requestKey] = useState(newRequestKey)
  const eligible = accounts.filter((a) => a.currency === currency)
  const [values, setValues] = useState({ person: "", amount: "", accountId: eligible[0]?.id ?? "", lentOn: today, expectedOn: "", note: "" })
  const { errors, formError, serverShort, setServerShort, pending, submit } = useSubmit(onDone)
  const set = (name: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => {
    if (name === "amount") setServerShort(null)
    setValues((v) => ({ ...v, [name]: e.target.value }))
  }
  const amount = parseAmount(values.amount, currency)
  const account = eligible.find((a) => a.id === values.accountId)
  const short = amount.ok && account ? shortfallMinor(account.balanceMinor, amount.minor) : 0
  const warning = serverShort ?? (short > 0 && account ? lendShortfallMessage(short, account.name, currency) : null)
  function save(allowShortfall: boolean) {
    void submit(() => lendMoneyAction({ ...values, allowShortfall: allowShortfall ? "true" : "", idempotencyKey: requestKey }))
  }
  if (eligible.length === 0) return <NoAccounts />
  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        save(false)
      }}
    >
      <Scroll>
        {formError && <FormMessage tone="error">{formError}</FormMessage>}
        <PersonField value={values.person} error={errors.person} onChange={set("person")} />
        <TextField
          name="amount"
          label={`Amount (${currencySymbol(currency)})`}
          inputMode="decimal"
          autoComplete="off"
          value={values.amount}
          error={errors.amount}
          onChange={set("amount")}
          onBlur={() => setValues((v) => ({ ...v, amount: regroupAmountInput(v.amount, currency) }))}
        />
        <div className="grid items-start gap-3 md:grid-cols-2">
          <AccountPicker
            label="Lent from"
            accounts={eligible}
            value={values.accountId}
            error={errors.accountId}
            onChange={(id) => {
              setServerShort(null)
              setValues((v) => ({ ...v, accountId: id }))
            }}
          />
          <TextField name="lentOn" type="date" label="Lent on" max={today} value={values.lentOn} error={errors.lentOn} hint={inWords(values.lentOn)} onChange={set("lentOn")} />
        </div>
        <ReturnFields values={values} set={set} errors={errors} minExpected={values.lentOn || today} />
        <p className="text-xs text-muted-foreground">It comes out of the account but isn&apos;t spending. It counts in net worth as &ldquo;Owed to you&rdquo; until it&apos;s back.</p>
        {warning && <ShortfallWarning warning={warning} pending={pending} actionLabel="Lend anyway" hint={LEND_HINT} onPayAnyway={() => save(true)} />}
      </Scroll>
      <Footer pending={pending} label="Lend money" />
    </form>
  )
}

/**
 * Edit a lending: the person, return date and note, and the amount, date or account it came
 * from. Not below what has come back; the amount can't change while "won't get it back" stands.
 */
export function EditLendingForm({ lending, accounts, today, onDone }: { lending: Lending; accounts: readonly PayingAccount[]; today: string; onDone: () => void }) {
  const [requestKey] = useState(newRequestKey)
  const c = lending.currency
  const eligible = accounts.filter((a) => a.currency === c)
  const start = {
    person: lending.person,
    expectedOn: lending.expectedOn ?? "",
    note: lending.note ?? "",
    amount: minorToGroupedInputString(lending.lentMinor, c),
    accountId: lending.fromAccountId,
    lentOn: lending.lentOn,
  }
  const [values, setValues] = useState(start)
  const { errors, formError, serverShort, setServerShort, pending, submit } = useSubmit(onDone)
  const set = (name: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => {
    if (name === "amount" || name === "lentOn") setServerShort(null)
    setValues((v) => ({ ...v, [name]: e.target.value }))
  }
  const amount = parseAmount(values.amount, c)
  const changeMoney = (amount.ok ? amount.minor : -1) !== lending.lentMinor || values.accountId !== start.accountId || values.lentOn !== start.lentOn
  const changeDetails = values.person.trim() !== start.person || values.expectedOn !== start.expectedOn || values.note.trim() !== start.note
  const writtenOff = lending.status === "written_off"
  const account = eligible.find((a) => a.id === values.accountId)
  // The old amount goes back to its account when the entry is replaced.
  const available = account ? account.balanceMinor + (account.id === lending.fromAccountId ? lending.lentMinor : 0) : 0
  const short = changeMoney && amount.ok && account ? shortfallMinor(available, amount.minor) : 0
  const warning = serverShort ?? (short > 0 && account ? lendShortfallMessage(short, account.name, c) : null)
  // A return date already set may stay even when past; a new one is today or later.
  const minExpected = lending.expectedOn && lending.expectedOn < today ? lending.expectedOn : today
  function save(allowShortfall: boolean) {
    void submit(() =>
      editLendingAction({
        ...values,
        lendingId: lending.id,
        allowShortfall: allowShortfall ? "true" : "",
        idempotencyKey: requestKey,
        changeMoney: changeMoney ? "true" : "",
        changeDetails: changeDetails ? "true" : "",
        currentExpectedOn: lending.expectedOn ?? "",
      }),
    )
  }
  const sym = currencySymbol(c)
  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        save(false)
      }}
    >
      <Scroll>
        {formError && <FormMessage tone="error">{formError}</FormMessage>}
        <PersonField value={values.person} error={errors.person} onChange={set("person")} />
        {writtenOff ? (
          <FormMessage tone="info">The amount and date can&apos;t change while it&apos;s marked &ldquo;won&apos;t get it back&rdquo;. Undo that first.</FormMessage>
        ) : (
          <>
            <TextField
              name="amount"
              label={`Amount lent (${sym})`}
              inputMode="decimal"
              autoComplete="off"
              value={values.amount}
              error={errors.amount}
              hint={lending.receivedMinor > 0 ? `At least ${money(lending.receivedMinor, c)}, what has come back` : undefined}
              onChange={set("amount")}
              onBlur={() => setValues((v) => ({ ...v, amount: regroupAmountInput(v.amount, c) }))}
            />
            {eligible.length === 0 ? (
              <FormMessage tone="info">Add a bank, cash or other account on the Income page first.</FormMessage>
            ) : (
              <div className="grid items-start gap-3 md:grid-cols-2">
                <AccountPicker
                  label="Lent from"
                  accounts={eligible}
                  value={values.accountId}
                  error={errors.accountId}
                  onChange={(id) => {
                    setServerShort(null)
                    setValues((v) => ({ ...v, accountId: id }))
                  }}
                />
                <TextField name="lentOn" type="date" label="Lent on" max={today} value={values.lentOn} error={errors.lentOn} hint={inWords(values.lentOn)} onChange={set("lentOn")} />
              </div>
            )}
          </>
        )}
        <ReturnFields values={values} set={set} errors={errors} minExpected={minExpected} />
        {warning && <ShortfallWarning warning={warning} pending={pending} actionLabel="Lend anyway" hint={LEND_HINT} onPayAnyway={() => save(true)} />}
      </Scroll>
      <Footer pending={pending} label="Save changes" />
    </form>
  )
}

/**
 * Money received back, part or all, into a bank, cash or other account; or a receipt being
 * corrected (`receipt`). "Received the rest" fills in what is still owed.
 */
export function ReceiveForm({
  lending,
  receipt,
  accounts,
  today,
  onDone,
}: {
  lending: Lending
  receipt?: LentReceipt
  accounts: readonly PayingAccount[]
  today: string
  onDone: () => void
}) {
  const [requestKey] = useState(newRequestKey)
  const c = lending.currency
  const eligible = accounts.filter((a) => a.currency === c)
  // For a correction, what is owed includes the receipt being changed.
  const owedMinor = lending.owedMinor + (receipt?.amountMinor ?? 0)
  const [values, setValues] = useState({
    amount: receipt ? minorToGroupedInputString(receipt.amountMinor, c) : "",
    accountId: receipt?.accountId ?? (eligible.some((a) => a.id === lending.fromAccountId) ? lending.fromAccountId : (eligible[0]?.id ?? "")),
    receivedOn: receipt?.receivedOn ?? today,
  })
  const { errors, formError, pending, submit } = useSubmit(onDone)
  const set = (name: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [name]: e.target.value }))
  const rest = minorToGroupedInputString(owedMinor, c)
  const amount = parseAmount(values.amount, c)
  if (eligible.length === 0) return <NoAccounts />
  return (
    <form
      noValidate
      className="grid gap-3.5"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(() =>
          receipt
            ? editLentReceiptAction({ ...values, eventId: receipt.eventId, idempotencyKey: requestKey })
            : receiveLentMoneyAction({ ...values, lendingId: lending.id, idempotencyKey: requestKey }),
        )
      }}
    >
      {formError && <FormMessage tone="error">{formError}</FormMessage>}
      <div className="grid gap-1.5">
        <TextField
          name="amount"
          label={`Amount received (${currencySymbol(c)})`}
          inputMode="decimal"
          autoComplete="off"
          value={values.amount}
          error={errors.amount}
          hint={`Still owed ${money(owedMinor, c)}`}
          onChange={set("amount")}
          onBlur={() => setValues((v) => ({ ...v, amount: regroupAmountInput(v.amount, c) }))}
        />
        {!(amount.ok && amount.minor === owedMinor) && (
          <div>
            <Button type="button" variant="secondary" size="sm" onClick={() => setValues((v) => ({ ...v, amount: rest }))}>
              Received the rest ({money(owedMinor, c)})
            </Button>
          </div>
        )}
      </div>
      <div className="grid items-start gap-3 md:grid-cols-2">
        <AccountPicker label="Received into" accounts={eligible} value={values.accountId} error={errors.accountId} onChange={(id) => setValues((v) => ({ ...v, accountId: id }))} />
        <TextField name="receivedOn" type="date" label="Received on" min={lending.lentOn} max={today} value={values.receivedOn} error={errors.receivedOn} hint={inWords(values.receivedOn)} onChange={set("receivedOn")} />
      </div>
      <p className="text-xs text-muted-foreground">It goes into the account but isn&apos;t income. Once nothing is owed, it moves to Settled.</p>
      <Footer pending={pending} label={receipt ? "Save" : amount.ok && amount.minor === owedMinor ? "Received the rest" : "Received"} />
    </form>
  )
}
