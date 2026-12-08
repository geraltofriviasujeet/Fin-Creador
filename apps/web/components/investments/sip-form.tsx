"use client"

import { useMemo, useState } from "react"
import { type Instrument, type SipItem, type WriteResult, newRequestKey, sipDayText } from "@fin-creador/api"
import { minorToInputString, nextSipDate } from "@fin-creador/domain"
import { NO_ACCOUNT, type PayingAccount, SIP_NO_ACCOUNT_LABEL, sipFormSchema } from "@fin-creador/schemas"
import { saveSipAction } from "@/app/(app)/investments/actions"
import { fullDate, money } from "@/components/transactions/display"
import { Button } from "@/components/ui/button"
import { DialogClose } from "@/components/ui/dialog"
import { FormMessage, TextField } from "@/components/ui/field"
import { toast } from "@/components/ui/toast"
import { useSaveTransition } from "@/lib/use-save-transition"
import { AccountChoice } from "./account-choice"


// Set up an SIP on a mutual fund (14.8c), or edit one: the amount, end date and "Paid from" change;
// the day and start date stay. Nothing is bought by itself: each instalment shows as due on its
// date (Home's Coming up and the fund) until it is recorded or skipped.

const NETWORK = "We couldn't reach the server. Your details are kept; try again."
const PREVIEW_KEY = "00000000-0000-4000-8000-000000000000"

type Values = { amount: string; dayOfMonth: string; startDate: string; endDate: string }

export function SipForm({
  today,
  instrument,
  sip,
  accounts,
  defaultAccountId,
  onDone,
}: {
  today: string
  instrument: Instrument
  /** Edit this SIP instead of setting one up. */
  sip?: SipItem
  accounts: readonly PayingAccount[]
  defaultAccountId: string | null
  onDone: () => void
}) {
  const [requestKey] = useState(newRequestKey)
  const [values, setValues] = useState<Values>(() =>
    sip
      ? { amount: minorToInputString(sip.amountMinor, "INR"), dayOfMonth: String(sip.dayOfMonth), startDate: sip.startDate, endDate: sip.endDate ?? "" }
      : { amount: "", dayOfMonth: String(Number(today.slice(8, 10))), startDate: today, endDate: "" },
  )
  const [accountId, setAccountId] = useState<string>(() => (sip ? (sip.accountId ?? NO_ACCOUNT) : (defaultAccountId ?? NO_ACCOUNT)))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, save] = useSaveTransition()
  const set = (name: keyof Values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [name]: e.target.value }))

  // The first instalment on or after the start date, as the person types.
  const preview = useMemo(() => {
    const parsed = sipFormSchema({ today }).safeParse({ ...values, accountId, sipId: "", instrumentId: instrument.id, idempotencyKey: PREVIEW_KEY })
    if (!parsed.success || sip) return null
    const first = nextSipDate({ dayOfMonth: parsed.data.dayOfMonth!, startDate: parsed.data.startDate!, endDate: parsed.data.endDate }, parsed.data.startDate!)
    return { amountMinor: parsed.data.amountMinor, first }
  }, [values, accountId, today, instrument.id, sip])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending) return
    setFormError(null)
    save(async () => {
      let result: WriteResult
      try {
        result = await saveSipAction({ ...values, accountId, sipId: sip?.id ?? "", instrumentId: sip ? "" : instrument.id, idempotencyKey: sip ? "" : requestKey })
      } catch {
        result = { status: "error", message: NETWORK }
      }
      if (result.status === "success") {
        const message = result.message
        return () => {
          toast.success(message)
          onDone()
        }
      }
      const failed = result
      return () => {
        setFormError(failed.message)
        setErrors(failed.fieldErrors ?? {})
      }
    })
  }

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="-mx-1 grid min-h-0 flex-1 content-start gap-3.5 overflow-y-auto px-1 pb-1">
        {formError && <FormMessage tone="error">{formError}</FormMessage>}
        <p className="rounded-xl bg-canvas px-3 py-2.5 text-sm font-semibold">{instrument.name}</p>
        <div className="grid items-start gap-3 md:grid-cols-2">
          <TextField name="amount" label="SIP amount (₹)" inputMode="decimal" autoComplete="off" placeholder="e.g. 5,000" value={values.amount} error={errors.amount} onChange={set("amount")} autoFocus />
          {sip ? (
            <p className="grid gap-0.5 self-center text-sm">
              <span className="text-xs text-muted-foreground">Every month</span>
              <span className="font-semibold">{sipDayText(sip.dayOfMonth)}, from {fullDate(sip.startDate)}</span>
            </p>
          ) : (
            <TextField
              name="dayOfMonth"
              label="SIP day of the month"
              inputMode="numeric"
              autoComplete="off"
              hint="1 to 31. In shorter months, the last day."
              value={values.dayOfMonth}
              error={errors.dayOfMonth}
              onChange={set("dayOfMonth")}
            />
          )}
          {!sip && <TextField name="startDate" label="Start from" type="date" min={today} value={values.startDate} error={errors.startDate} onChange={set("startDate")} />}
          <TextField name="endDate" label="End date (optional)" type="date" min={sip ? undefined : values.startDate} hint="Leave empty to keep it going." value={values.endDate} error={errors.endDate} onChange={set("endDate")} />
        </div>
        <AccountChoice
          label="Paid from"
          accounts={accounts}
          value={accountId}
          error={errors.accountId}
          onChange={setAccountId}
          noneLabel={SIP_NO_ACCOUNT_LABEL}
          noneHint="Recording an instalment won't change any balance, and it isn't counted in Safe to spend."
          accountHint="Each instalment you record moves to Investments: not counted as spending."
        />
        <p className="text-xs text-muted-foreground">Nothing is bought by itself. On the SIP day it shows as due; record it with the units or NAV from the fund&apos;s SMS, or skip it.</p>
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-t border-line pt-3">
        <div aria-live="polite" className="grid min-w-0 flex-1 basis-60 gap-0.5 text-sm">
          {preview ? (
            <p>
              <span className="font-semibold">{money(preview.amountMinor, "INR")} a month</span>
              <span className="text-muted-foreground">{preview.first ? ` · first on ${fullDate(preview.first)}` : " · no instalment before the end date"}</span>
            </p>
          ) : sip ? (
            <p className="text-muted-foreground">Changes apply to instalments not yet recorded.</p>
          ) : (
            <p className="text-muted-foreground">Enter the amount, day and start to see the first instalment.</p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <DialogClose render={<Button type="button" variant="secondary" />}>Cancel</DialogClose>
          <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
            {pending ? "Saving…" : sip ? "Save changes" : "Set up SIP"}
          </Button>
        </div>
      </div>
    </form>
  )
}
