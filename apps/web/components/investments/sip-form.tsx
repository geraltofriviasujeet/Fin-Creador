"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Search } from "lucide-react"
import { type Instrument, type SipItem, type WriteResult, SEARCH_MIN_LENGTH, fundDetailsLine, newRequestKey, sipDayText } from "@fin-creador/api"
import { formatPriceScaled, minorToInputString, nextSipDate } from "@fin-creador/domain"
import { NO_ACCOUNT, type PayingAccount, SIP_NO_ACCOUNT_LABEL, sipFormSchema } from "@fin-creador/schemas"
import { saveSipAction, searchSipFundsAction } from "@/app/(app)/investments/actions"
import { fullDate, money } from "@/components/transactions/display"
import { Button } from "@/components/ui/button"
import { DialogClose } from "@/components/ui/dialog"
import { FormMessage, TextField } from "@/components/ui/field"
import { toast } from "@/components/ui/toast"
import { useSaveTransition } from "@/lib/use-save-transition"
import { AccountChoice } from "./account-choice"


// Set up an SIP on a mutual fund (14.8c), or edit one: the amount, end date and "Paid from" change;
// the day and start date stay. Nothing is bought by itself: each instalment shows as due on its
// date (Home's Coming up and the fund) until it is recorded or skipped. From the SIPs tab (no
// `instrument`) it starts with a search over the funds that take SIPs; the fund need not be held.

const NETWORK = "We couldn't reach the server. Your details are kept; try again."
const PREVIEW_KEY = "00000000-0000-4000-8000-000000000000"

type Values = { amount: string; dayOfMonth: string; startDate: string; endDate: string }

export function SipForm(props: {
  today: string
  instrument?: Instrument
  sip?: SipItem
  accounts: readonly PayingAccount[]
  defaultAccountId: string | null
  onDone: () => void
}) {
  const [chosen, setChosen] = useState<Instrument | null>(props.instrument ?? null)
  if (!chosen) return <SipFundSearch onChoose={setChosen} />
  return <SipDetailsForm {...props} instrument={chosen} onChange={props.instrument ? undefined : () => setChosen(null)} />
}

function SipDetailsForm({
  today,
  instrument,
  sip,
  accounts,
  defaultAccountId,
  onDone,
  onChange,
}: {
  today: string
  instrument: Instrument
  /** Edit this SIP instead of setting one up. */
  sip?: SipItem
  accounts: readonly PayingAccount[]
  defaultAccountId: string | null
  onDone: () => void
  /** Back to the fund search (set up from the SIPs tab). */
  onChange?: () => void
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
        <div className="flex items-start gap-3 rounded-xl bg-canvas px-3 py-2.5">
          <p className="grid min-w-0 flex-1 gap-0.5">
            <span className="text-sm font-semibold">{instrument.name}</span>
            {fundDetailsLine(instrument) && <span className="text-xs text-muted-foreground">{fundDetailsLine(instrument)}</span>}
          </p>
          {onChange && (
            <Button type="button" variant="ghost" size="sm" className="-mr-1 shrink-0" onClick={onChange}>
              Change
            </Button>
          )}
        </div>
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

type SearchState = { status: "idle" } | { status: "searching" } | { status: "done"; query: string; results: Instrument[] } | { status: "error"; message: string }

/** Funds that take SIPs: open-ended, no ETFs or FMPs. Fund house, category and plan tell similar schemes apart. */
function SipFundSearch({ onChoose }: { onChoose: (fund: Instrument) => void }) {
  const [query, setQuery] = useState("")
  const [state, setState] = useState<SearchState>({ status: "idle" })
  const latest = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  function change(text: string) {
    setQuery(text)
    clearTimeout(timer.current)
    const q = text.trim()
    const request = ++latest.current
    if (q.length < SEARCH_MIN_LENGTH) {
      setState({ status: "idle" })
      return
    }
    setState({ status: "searching" })
    timer.current = setTimeout(async () => {
      try {
        const result = await searchSipFundsAction(q)
        if (request !== latest.current) return
        setState(result.ok ? { status: "done", query: q, results: result.results } : { status: "error", message: result.message })
      } catch {
        if (request === latest.current) setState({ status: "error", message: "We couldn't reach the server. Try again." })
      }
    }, 300)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-[33px] left-3 size-4 text-muted-foreground" />
        <TextField
          name="sipFundSearch"
          type="search"
          label="Search a mutual fund"
          hint="Scheme name, fund house, AMFI scheme code or ISIN"
          autoComplete="off"
          className="[&_input]:pl-9"
          value={query}
          onChange={(e) => change(e.target.value)}
          autoFocus
        />
      </div>
      <div aria-live="polite" className="sr-only">
        {state.status === "done" ? `${state.results.length} ${state.results.length === 1 ? "result" : "results"}` : ""}
      </div>
      <div className="-mx-1 mt-3 min-h-0 flex-1 overflow-y-auto px-1">
        {state.status === "idle" && <p className="text-xs text-muted-foreground">Only open-ended funds that take SIPs are listed: no closed-ended, interval, FMP or ETF schemes.</p>}
        {state.status === "searching" && <p className="text-sm text-muted-foreground">Searching…</p>}
        {state.status === "error" && <FormMessage tone="error">{state.message}</FormMessage>}
        {state.status === "done" && state.results.length === 0 && <p className="text-sm text-muted-foreground">No fund that takes SIPs matches “{state.query}”.</p>}
        {state.status === "done" && state.results.length > 0 && (
          <ul aria-label="Search results" className="grid gap-1">
            {state.results.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => onChoose(i)}
                  className="flex w-full items-start gap-3 rounded-lg border border-line px-3 py-2 text-left outline-none hover:bg-canvas focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="text-sm font-semibold">{i.name}</span>
                    <span className="text-xs text-muted-foreground">{fundDetailsLine(i) || `AMFI ${i.sourceCode}`}</span>
                  </span>
                  <span className="grid shrink-0 justify-items-end gap-0.5 text-right">
                    <span className="text-sm font-semibold tabular-nums">{formatPriceScaled(i.lastPriceScaled)}</span>
                    <span className="text-xs text-muted-foreground">NAV {fullDate(i.priceDate)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-3 flex justify-end border-t border-line pt-3">
        <DialogClose render={<Button type="button" variant="secondary" />}>Cancel</DialogClose>
      </div>
    </div>
  )
}
