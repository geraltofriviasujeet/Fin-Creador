"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Search } from "lucide-react"
import { type HoldingItem, type Instrument, type InstrumentKind, type WriteResult, SEARCH_MIN_LENGTH, newRequestKey } from "@fin-creador/api"
import { formatPriceScaled, holdingFigures, minorToInputString, scaledToInputString } from "@fin-creador/domain"
import { NO_ACCOUNT, type PayingAccount, SIP_NO_ACCOUNT_LABEL, holdingFormSchema } from "@fin-creador/schemas"
import { saveHoldingAction, searchInstrumentsAction } from "@/app/(app)/investments/actions"
import { fullDate, money } from "@/components/transactions/display"
import { Button } from "@/components/ui/button"
import { DialogClose } from "@/components/ui/dialog"
import { FormMessage, TextField } from "@/components/ui/field"
import { AccountChoice } from "./account-choice"
import { toast } from "@/components/ui/toast"
import { useSaveTransition } from "@/lib/use-save-transition"
import { cn } from "cn"
import { KindChip, ProfitText, priceLabel } from "./display"

// Add a holding in two steps (search the instrument, then units, buy price and date) or edit
// one (the instrument stays). "Add more" (14.8b) opens it on a holding's instrument (`preset`),
// with no search. A fund can be entered by the amount paid, with the units or the NAV; with
// neither, the NAV we hold is used when it is the buy date's. The preview uses the same shared
// schema and domain maths the server uses to save it. "Record this SIP" (14.8c, `sip`) opens it on
// the fund by amount, with the SIP's amount, date and account filled in.

const NETWORK = "We couldn't reach the server. Your details are kept; try again."
const PREVIEW_KEY = "00000000-0000-4000-8000-000000000000"
const SEARCH_DELAY_MS = 300

type Values = { units: string; buyPrice: string; buyDate: string; amount: string }
/** How a purchase is typed (14.8b): units and price, or (a fund) the amount paid. */
type Entry = "units" | "amount"

const codeLine = (i: Instrument) => [i.source === "bse" ? `BSE ${i.sourceCode}` : `AMFI ${i.sourceCode}`, i.symbol, i.isin].filter(Boolean).join(" · ")

/** What the search looks for: every kind (All tab) or one (Shares, Mutual funds, ETFs tabs). */
const SEARCH_TEXT: Record<InstrumentKind | "any", { label: string; hint: string; none: string }> = {
  any: { label: "Search a fund or share", hint: "Name, ticker, scheme or scrip code, or ISIN", none: "funds and shares" },
  share: { label: "Search a share", hint: "Name, ticker, BSE scrip code or ISIN", none: "shares" },
  fund: { label: "Search a mutual fund", hint: "Scheme name, AMFI scheme code or ISIN", none: "mutual funds" },
  etf: { label: "Search an ETF", hint: "Name, ticker, BSE scrip code or ISIN", none: "ETFs" },
}

export function HoldingForm({
  today,
  item,
  preset,
  kind,
  accounts,
  defaultAccountId,
  sip,
  onDone,
}: {
  today: string
  item?: HoldingItem
  /** Add more: the holding's instrument, fixed. */
  preset?: Instrument
  kind?: InstrumentKind
  /** "Paid from" (14.8b): active INR bank, cash and other accounts. */
  accounts: readonly PayingAccount[]
  /** A new buy starts on the last-used account; none means "Already own this". */
  defaultAccountId: string | null
  /** Record this SIP instalment (with `preset`, the SIP's fund). */
  sip?: { sipId: string; date: string; amountMinor: number; accountId: string | null }
  onDone: () => void
}) {
  const [instrument, setInstrument] = useState<Instrument | null>(item?.instrument ?? preset ?? null)
  // A fund bought again (Add more) starts by amount; a new holding by units, as before.
  const [entry, setEntry] = useState<Entry>(preset ? "amount" : "units")
  const byAmount = !item && instrument?.kind === "fund" && entry === "amount"
  // One key per opened form; a retry after a failure reuses it, so the record is added once.
  const [requestKey] = useState(newRequestKey)
  const [values, setValues] = useState<Values>(() =>
    item
      ? { units: scaledToInputString(item.unitsScaled), buyPrice: scaledToInputString(item.buyPriceScaled), buyDate: item.buyDate, amount: "" }
      : sip
        ? { units: "", buyPrice: "", buyDate: sip.date, amount: minorToInputString(sip.amountMinor, "INR") }
        : { units: "", buyPrice: "", buyDate: today, amount: "" },
  )
  const [accountId, setAccountId] = useState<string>(() =>
    item ? (item.accountId ?? NO_ACCOUNT) : sip ? (sip.accountId ?? NO_ACCOUNT) : (defaultAccountId ?? NO_ACCOUNT),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, save] = useSaveTransition()
  const set = (name: keyof Values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [name]: e.target.value }))

  // By amount with neither units nor NAV: the NAV we hold counts only on its own date.
  const storedNav = byAmount && values.units.trim() === "" && values.buyPrice.trim() === "" && instrument?.priceDate === values.buyDate
  const preview = useMemo(() => {
    if (!instrument) return null
    const typed = storedNav ? { ...values, buyPrice: scaledToInputString(instrument.lastPriceScaled) } : values
    const parsed = holdingFormSchema({ today }).safeParse({ ...typed, entry: byAmount ? "amount" : "units", holdingId: "", instrumentId: instrument.id, idempotencyKey: PREVIEW_KEY })
    if (!parsed.success) return null
    return holdingFigures({ instrumentId: instrument.id, unitsScaled: parsed.data.unitsScaled, buyPriceScaled: parsed.data.buyPriceScaled }, instrument.lastPriceScaled)
  }, [instrument, values, today, byAmount, storedNav])

  // The dialog closes (and the toast shows) only once the page shows the saved record.
  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !instrument) return
    setFormError(null)
    save(async () => {
      let result: WriteResult
      try {
        result = await saveHoldingAction({
          ...values,
          entry: byAmount ? "amount" : "units",
          accountId,
          holdingId: item?.id ?? "",
          instrumentId: item ? "" : instrument.id,
          idempotencyKey: item ? "" : requestKey,
          sipId: sip?.sipId ?? "",
          sipDate: sip?.date ?? "",
        })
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

  if (!instrument) return <InstrumentSearch kind={kind} onChoose={setInstrument} />

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="-mx-1 grid min-h-0 flex-1 content-start gap-3.5 overflow-y-auto px-1 pb-1">
        {formError && <FormMessage tone="error">{formError}</FormMessage>}
        {errors.instrumentId && <FormMessage tone="error">{errors.instrumentId}</FormMessage>}
        <div className="flex items-start gap-3 rounded-xl bg-canvas px-3 py-2.5">
          <div className="grid min-w-0 flex-1 gap-0.5">
            <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
              {instrument.name} <KindChip kind={instrument.kind} />
            </p>
            <p className="text-xs text-muted-foreground">{codeLine(instrument)}</p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {priceLabel(instrument.source)} {formatPriceScaled(instrument.lastPriceScaled)} on {fullDate(instrument.priceDate)}
            </p>
          </div>
          {!item && !preset && (
            <Button type="button" variant="ghost" size="sm" className="-mr-1 shrink-0" onClick={() => setInstrument(null)}>
              Change
            </Button>
          )}
        </div>
        {!item && instrument.kind === "fund" && (
          <div role="radiogroup" aria-label="Enter this purchase by" className="flex w-max gap-0.5 rounded-lg bg-canvas p-0.5">
            {(
              [
                ["amount", "By amount"],
                ["units", "By units"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={entry === value}
                onClick={() => setEntry(value)}
                className={cn(
                  "h-[32px] rounded-md px-3 text-sm font-semibold outline-none focus-visible:outline-2 focus-visible:outline-ring",
                  entry === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {byAmount ? (
          <div className="grid items-start gap-3 md:grid-cols-2">
            <TextField name="amount" label="Amount paid (₹)" inputMode="decimal" autoComplete="off" placeholder="e.g. 5,000" value={values.amount} error={errors.amount} onChange={set("amount")} autoFocus />
            <TextField name="buyDate" label="Buy date" type="date" max={today} value={values.buyDate} error={errors.buyDate} onChange={set("buyDate")} />
            <TextField name="units" label="Units (optional)" inputMode="decimal" autoComplete="off" placeholder="From your statement" value={values.units} error={errors.units} onChange={set("units")} />
            <TextField name="buyPrice" label="NAV (optional)" inputMode="decimal" autoComplete="off" placeholder="e.g. 52.3456" value={values.buyPrice} error={errors.buyPrice} onChange={set("buyPrice")} />
            <p className="text-xs text-muted-foreground md:col-span-2">
              {instrument.priceDate === values.buyDate
                ? `Leave both empty to use the NAV of ${fullDate(instrument.priceDate)}: ${formatPriceScaled(instrument.lastPriceScaled)}.`
                : `We only have the NAV of ${fullDate(instrument.priceDate)}. For another date, enter the units from your statement or the NAV.`}
            </p>
          </div>
        ) : (
          <div className="grid items-start gap-3 md:grid-cols-3">
            <TextField name="units" label="Units" inputMode="decimal" autoComplete="off" placeholder="e.g. 12.5" hint="Up to 4 decimals" value={values.units} error={errors.units} onChange={set("units")} autoFocus />
            <TextField name="buyPrice" label="Buy price per unit (₹)" inputMode="decimal" autoComplete="off" placeholder="e.g. 1,250.50" value={values.buyPrice} error={errors.buyPrice} onChange={set("buyPrice")} />
            <TextField name="buyDate" label="Buy date" type="date" max={today} value={values.buyDate} error={errors.buyDate} onChange={set("buyDate")} />
          </div>
        )}
        <AccountChoice
          label="Paid from"
          accounts={accounts}
          value={accountId}
          error={errors.accountId}
          onChange={setAccountId}
          noneLabel={sip ? SIP_NO_ACCOUNT_LABEL : "Already own this (bought earlier)"}
          noneHint="Your bank balance won't change."
          accountHint="It moves to Investments: not counted as spending."
        />
      </div>

      {/* Sticky footer: the preview stays in view next to the buttons. */}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-t border-line pt-3">
        <div aria-live="polite" className="grid min-w-0 flex-1 basis-60 gap-0.5 text-sm">
          {preview ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold">Invested</span>
                <span className="font-heading text-lg font-bold tabular-nums">{money(preview.investedMinor, "INR")}</span>
              </p>
              {preview.valueMinor !== null && preview.profitMinor !== null && (
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground tabular-nums">
                  Value {money(preview.valueMinor, "INR")} at the last price · <ProfitText minor={preview.profitMinor} bps={preview.profitBps} className="text-xs" />
                </p>
              )}
            </>
          ) : (
            <p className="text-muted-foreground">{byAmount ? "Enter the amount and date to see the units." : "Enter units, buy price and date to see the invested amount."}</p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <DialogClose render={<Button type="button" variant="secondary" />}>Cancel</DialogClose>
          <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
            {pending ? "Saving…" : item ? "Save changes" : sip ? "Record SIP" : preset ? "Add purchase" : "Add holding"}
          </Button>
        </div>
      </div>
    </form>
  )
}

type SearchState = { status: "idle" } | { status: "searching" } | { status: "done"; query: string; results: Instrument[] } | { status: "error"; message: string }

function InstrumentSearch({ kind, onChoose }: { kind?: InstrumentKind; onChoose: (instrument: Instrument) => void }) {
  const text = SEARCH_TEXT[kind ?? "any"]
  const [query, setQuery] = useState("")
  const [state, setState] = useState<SearchState>({ status: "idle" })
  const latest = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  // Searches a moment after typing stops; only the newest answer is shown.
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
        const result = await searchInstrumentsAction(q, kind)
        if (request !== latest.current) return
        setState(result.ok ? { status: "done", query: q, results: result.results } : { status: "error", message: result.message })
      } catch {
        if (request === latest.current) setState({ status: "error", message: "We couldn't reach the server. Try again." })
      }
    }, SEARCH_DELAY_MS)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-[33px] left-3 size-4 text-muted-foreground" />
        <TextField
          name="instrumentSearch"
          type="search"
          label={text.label}
          hint={text.hint}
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
        {state.status === "searching" && <p className="text-sm text-muted-foreground">Searching…</p>}
        {state.status === "error" && <FormMessage tone="error">{state.message}</FormMessage>}
        {state.status === "done" && state.results.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nothing matches “{state.query}”. Only {text.none} with a price in the last 30 days are listed.
          </p>
        )}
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
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                      {i.name} <KindChip kind={i.kind} />
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{codeLine(i)}</span>
                  </span>
                  <span className="grid shrink-0 justify-items-end gap-0.5 text-right">
                    <span className="text-sm font-semibold tabular-nums">{formatPriceScaled(i.lastPriceScaled)}</span>
                    <span className="text-xs text-muted-foreground">{fullDate(i.priceDate)}</span>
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
