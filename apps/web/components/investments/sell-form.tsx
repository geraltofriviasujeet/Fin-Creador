"use client"

import { useMemo, useState } from "react"
import { type HoldingGroup, type SaleItem, type WriteResult, newRequestKey } from "@fin-creador/api"
import { formatPriceScaled, formatUnits, saleGainMinor, scaledToInputString, tradeAmountMinor } from "@fin-creador/domain"
import { NO_ACCOUNT, type PayingAccount, saleFormSchema } from "@fin-creador/schemas"
import { saveSaleAction } from "@/app/(app)/investments/actions"
import { fullDate, money } from "@/components/transactions/display"
import { Button } from "@/components/ui/button"
import { DialogClose } from "@/components/ui/dialog"
import { FormMessage, TextField } from "@/components/ui/field"
import { toast } from "@/components/ui/toast"
import { useSaveTransition } from "@/lib/use-save-transition"
import { cn } from "cn"
import { AccountChoice } from "./account-choice"
import { ProfitText } from "./display"

// Sell (14.8b): units (or, for a fund, the amount received) at a price or NAV per unit, on a date,
// received in an account or none. Never more than held: the preview and the server use the same
// shared schema; the database checks again date by date. The money comes back as a transfer,
// not income; the realised gain or loss is (price − average cost) × units.

const NETWORK = "We couldn't reach the server. Your details are kept; try again."
const PREVIEW_KEY = "00000000-0000-4000-8000-000000000000"

type Values = { units: string; price: string; soldOn: string; amount: string }

export function SellForm({
  today,
  group,
  sale,
  accounts,
  defaultAccountId,
  onDone,
}: {
  today: string
  group: HoldingGroup
  /** Edit this sale instead of adding one. */
  sale?: SaleItem
  accounts: readonly PayingAccount[]
  defaultAccountId: string | null
  onDone: () => void
}) {
  const { instrument } = group
  const fund = instrument.kind === "fund"
  // What can be sold: the units held, plus this sale's own when editing it.
  const held = group.totalUnitsScaled + (sale?.unitsScaled ?? 0)
  const [entry, setEntry] = useState<"units" | "amount">("units")
  const byAmount = fund && !sale && entry === "amount"
  const [requestKey] = useState(newRequestKey)
  const [values, setValues] = useState<Values>(() =>
    sale
      ? { units: scaledToInputString(sale.unitsScaled), price: scaledToInputString(sale.priceScaled), soldOn: sale.soldOn, amount: "" }
      : { units: "", price: scaledToInputString(instrument.lastPriceScaled), soldOn: today, amount: "" },
  )
  const [accountId, setAccountId] = useState<string>(() => (sale ? (sale.accountId ?? NO_ACCOUNT) : (defaultAccountId ?? NO_ACCOUNT)))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, save] = useSaveTransition()
  const set = (name: keyof Values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [name]: e.target.value }))

  const preview = useMemo(() => {
    const parsed = saleFormSchema({ today, heldUnitsScaled: held }).safeParse({
      ...values,
      entry: byAmount ? "amount" : "units",
      saleId: "",
      instrumentId: instrument.id,
      idempotencyKey: PREVIEW_KEY,
    })
    if (!parsed.success) return null
    const { unitsScaled, priceScaled } = parsed.data
    return {
      unitsScaled,
      amountMinor: tradeAmountMinor(unitsScaled, priceScaled),
      gainMinor: saleGainMinor(unitsScaled, priceScaled, group.averageBuyPriceScaled),
    }
  }, [values, today, held, byAmount, instrument.id, group.averageBuyPriceScaled])

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending) return
    setFormError(null)
    save(async () => {
      let result: WriteResult
      try {
        result = await saveSaleAction({
          ...values,
          entry: byAmount ? "amount" : "units",
          accountId,
          saleId: sale?.id ?? "",
          instrumentId: sale ? "" : instrument.id,
          idempotencyKey: sale ? "" : requestKey,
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

  const priceLabel = fund ? "NAV per unit (₹)" : "Sale price per unit (₹)"
  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="-mx-1 grid min-h-0 flex-1 content-start gap-3.5 overflow-y-auto px-1 pb-1">
        {formError && <FormMessage tone="error">{formError}</FormMessage>}
        <p className="rounded-xl bg-canvas px-3 py-2.5 text-sm tabular-nums">
          You hold <span className="font-semibold">{formatUnits(held)} units</span> at an average of {formatPriceScaled(group.averageBuyPriceScaled)}
          <span className="block text-xs text-muted-foreground">
            {fund ? "Latest NAV" : "Last price"} {formatPriceScaled(instrument.lastPriceScaled)} on {fullDate(instrument.priceDate)}
          </span>
        </p>
        {fund && !sale && (
          <div role="radiogroup" aria-label="Enter this sale by" className="flex w-max gap-0.5 rounded-lg bg-canvas p-0.5">
            {(
              [
                ["units", "By units"],
                ["amount", "By amount"],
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
        <div className="grid items-start gap-3 md:grid-cols-3">
          {byAmount ? (
            <TextField name="amount" label="Amount received (₹)" inputMode="decimal" autoComplete="off" placeholder="e.g. 5,000" value={values.amount} error={errors.amount ?? errors.units} onChange={set("amount")} autoFocus />
          ) : (
            <TextField name="units" label="Units sold" inputMode="decimal" autoComplete="off" placeholder="e.g. 20" hint="Up to 4 decimals" value={values.units} error={errors.units} onChange={set("units")} autoFocus />
          )}
          <TextField name="price" label={priceLabel} inputMode="decimal" autoComplete="off" value={values.price} error={errors.price} onChange={set("price")} />
          <TextField name="soldOn" label="Sale date" type="date" max={today} value={values.soldOn} error={errors.soldOn} onChange={set("soldOn")} />
        </div>
        <AccountChoice
          label="Received in"
          accounts={accounts}
          value={accountId}
          error={errors.accountId}
          onChange={setAccountId}
          noneLabel="Don't add to any account"
          noneHint="Use this if the money went somewhere you don't track."
          accountHint="It comes back from Investments: not counted as income."
        />
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-t border-line pt-3">
        <div aria-live="polite" className="grid min-w-0 flex-1 basis-60 gap-0.5 text-sm">
          {preview ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold">You receive</span>
                <span className="font-heading text-lg font-bold tabular-nums">{money(preview.amountMinor, "INR")}</span>
              </p>
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground tabular-nums">
                {byAmount && `${formatUnits(preview.unitsScaled)} units · `}Realised <ProfitText minor={preview.gainMinor} bps={null} className="text-xs" />
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Enter the units, price and date to see what you receive.</p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <DialogClose render={<Button type="button" variant="secondary" />}>Cancel</DialogClose>
          <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
            {pending ? "Saving…" : sale ? "Save changes" : "Sell"}
          </Button>
        </div>
      </div>
    </form>
  )
}
