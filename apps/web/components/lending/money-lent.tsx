"use client"

import { useState } from "react"
import { ChevronDown, Plus } from "lucide-react"
import { LENDING_TAG_LABEL, type Lending, type LendingsData, type LentReceipt, lendingTag, newRequestKey } from "@fin-creador/api"
import type { PayingAccount } from "@fin-creador/schemas"
import { cn } from "cn"
import { removeLendingAction, voidLendingEventAction, writeOffLendingAction } from "@/app/(app)/loans-liabilities/actions"
import { TALL_DIALOG } from "@/components/cards/forms"
import { ConfirmAction } from "@/components/loans/confirm"
import { MONEY_LENT_ID } from "@/components/loans/display"
import { fullDate, money } from "@/components/transactions/display"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { DialogContent } from "@/components/ui/dialog"
import { EditLendingForm, LendForm, ReceiveForm } from "./forms"

// "Money lent · Owed to you" on Loans & Liabilities (web; decisions log 2026-11-29 "Money lent").
// Figures come from packages/api/src/lending (lending_progress): nothing is worked out here.
// Open lendings first, by return date; settled and written-off ones in a collapsed list.
// Lent money is not in Total available and not a liability: net worth counts it as an asset.


export type LentOpen =
  | { kind: "lend" }
  | { kind: "receive" | "edit" | "writeOff" | "undo" | "remove"; lending: Lending }
  | { kind: "editReceipt" | "removeReceipt"; lending: Lending; receipt: LentReceipt }

/** Desktop columns: person, lent, expected back, received, still owed, actions. */
/** The actions column has a fixed width, so settled rows (no button) line up with open ones. */
const COLUMNS = "md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_9.5rem]"
const cellLabel = "text-xs text-muted-foreground md:sr-only"
const cell = "grid content-start gap-0.5 md:text-right"

export function MoneyLentBox({ view, today, onOpen }: { view: LendingsData; today: string; onOpen: (open: LentOpen) => void }) {
  const [showClosed, setShowClosed] = useState(false)
  const open = view.lendings.filter((l) => l.status === "open")
  const closed = view.lendings.filter((l) => l.status !== "open")
  return (
    <Card id={MONEY_LENT_ID} role="region" aria-labelledby="money-lent-title" className="scroll-mt-20 px-0 py-0 md:px-0 md:py-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-3.5 pb-2.5 md:px-5">
        <div className="grid gap-0.5">
          <h2 id="money-lent-title" className="font-heading text-lg font-bold">
            Money lent <span className="font-normal text-muted-foreground">· Owed to you</span>
          </h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {view.lendings.length > 0 && (
              <>
                Owed to you <span className="font-semibold text-ink">{money(view.owedToYouMinor, view.currency)}</span> ·{" "}
              </>
            )}
            Not in Total available; counted in net worth
          </p>
        </div>
        <Button onClick={() => onOpen({ kind: "lend" })}>
          <Plus aria-hidden="true" />
          Lend money
        </Button>
      </div>

      {open.length === 0 ? (
        <div className="grid justify-items-start gap-1.5 border-t border-line px-4 py-3 md:px-5">
          <p className="text-sm font-semibold">{closed.length > 0 ? "Nothing owed to you right now" : "No money lent yet"}</p>
          <p className="text-sm text-muted-foreground">
            Lent money to a friend or family member? Record it here. It comes out of your account without counting as spending, and we remind you when it&apos;s due back.
          </p>
        </div>
      ) : (
        <>
          <div aria-hidden="true" className={cn("hidden gap-3 border-y border-line px-5 py-2 text-xs font-semibold text-muted-foreground md:grid", COLUMNS)}>
            <span>Lent to</span>
            <span className="text-right">Lent</span>
            <span className="text-right">Expected back</span>
            <span className="text-right">Received</span>
            <span className="text-right">Still owed</span>
            <span className="sr-only">Actions</span>
          </div>
          <ul aria-label="Money lent" className="border-t border-line md:border-t-0">
            {open.map((l) => (
              <LendingRow key={l.id} lending={l} today={today} onOpen={onOpen} />
            ))}
          </ul>
        </>
      )}

      {closed.length > 0 && (
        <div className="border-t border-line px-4 py-2 md:px-5">
          <Button variant="link" size="sm" aria-expanded={showClosed} onClick={() => setShowClosed((s) => !s)}>
            {showClosed ? "Hide" : "Show"} settled and written off ({closed.length})
          </Button>
          {showClosed && (
            <ul aria-label="Settled and written off" className="-mx-4 mt-1 md:-mx-5">
              {closed.map((l) => (
                <LendingRow key={l.id} lending={l} today={today} onOpen={onOpen} />
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  )
}

function StatusBadge({ lending, today }: { lending: Lending; today: string }) {
  if (lending.status === "settled") return <Badge tone="positive">Settled</Badge>
  if (lending.status === "written_off") return <Badge tone="neutral">Won&apos;t get back</Badge>
  const tag = lendingTag(lending, today)
  return tag ? <Badge tone={tag === "overdue" ? "negative" : "info"}>{LENDING_TAG_LABEL[tag]}</Badge> : null
}

function LendingRow({ lending: l, today, onOpen }: { lending: Lending; today: string; onOpen: (open: LentOpen) => void }) {
  const [expanded, setExpanded] = useState(false)
  const c = l.currency
  const id = `lending-${l.id}`
  return (
    <li className="border-b border-line last:border-b-0">
      <div className={cn("grid grid-cols-2 items-start gap-x-3 gap-y-2 px-4 py-2.5 md:items-center md:px-5", COLUMNS)}>
        <div className="col-span-2 min-w-0 md:col-span-1">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={id}
            onClick={() => setExpanded((e) => !e)}
            className="-mx-1 flex max-w-full items-start gap-1 rounded-md px-1 text-left outline-none focus-visible:outline-2 focus-visible:outline-ring"
          >
            <ChevronDown aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-sm font-semibold">{l.person}</span>
                <StatusBadge lending={l} today={today} />
              </span>
              <span className="block text-xs text-muted-foreground">{l.note ?? `From ${l.fromAccountName}`}</span>
            </span>
          </button>
        </div>
        <div className={cell}>
          <span className={cellLabel}>Lent</span>
          <span className="text-sm tabular-nums">{money(l.lentMinor, c)}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{fullDate(l.lentOn)}</span>
        </div>
        <div className={cell}>
          <span className={cellLabel}>Expected back</span>
          <span className={cn("text-sm tabular-nums", lendingTag(l, today) === "overdue" && "font-semibold text-danger")}>{l.expectedOn ? fullDate(l.expectedOn) : "No date"}</span>
        </div>
        <div className={cell}>
          <span className={cellLabel}>Received</span>
          <span className="text-sm tabular-nums">{money(l.receivedMinor, c)}</span>
          {l.writtenOffMinor > 0 && <span className="text-xs text-muted-foreground tabular-nums">{money(l.writtenOffMinor, c)} written off</span>}
        </div>
        <div className={cell}>
          <span className={cellLabel}>Still owed</span>
          <span className="text-sm font-semibold tabular-nums">{money(l.owedMinor, c)}</span>
        </div>
        <div className="col-span-2 -mr-2 flex flex-wrap justify-end gap-0.5 md:col-span-1">
          {l.status === "open" && (
            <Button variant="secondary" size="sm" aria-label={`Received money from ${l.person}`} onClick={() => onOpen({ kind: "receive", lending: l })}>
              Received money
            </Button>
          )}
        </div>
      </div>
      {l.status === "written_off" && (
        <p role="note" className="mx-4 mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-canvas px-3 py-1.5 text-xs md:mx-5">
          <span>
            Marked &ldquo;won&apos;t get it back&rdquo;{l.writtenOffOn && ` on ${fullDate(l.writtenOffOn)}`}: {money(l.writtenOffMinor, c)} counted as spending.
          </span>
          <Button variant="secondary" size="sm" aria-label={`Undo "won't get it back" for ${l.person}`} onClick={() => onOpen({ kind: "undo", lending: l })}>
            Undo &ldquo;won&apos;t get it back&rdquo;
          </Button>
        </p>
      )}
      {expanded && <LendingDetail id={id} lending={l} onOpen={onOpen} />}
    </li>
  )
}

function LendingDetail({ id, lending: l, onOpen }: { id: string; lending: Lending; onOpen: (open: LentOpen) => void }) {
  const c = l.currency
  const removable = l.receipts.length === 0 && l.status !== "written_off"
  return (
    <div id={id} className="mx-4 mb-3 grid gap-3 rounded-xl bg-canvas px-3 py-3 md:mx-5">
      <p className="text-xs text-muted-foreground">
        Lent {money(l.lentMinor, c)} from {l.fromAccountName} on {fullDate(l.lentOn)}.
      </p>
      {l.receipts.length > 0 ? (
        <div className="grid gap-1">
          <h4 className="text-xs font-semibold text-muted-foreground">Money received</h4>
          <ul aria-label={`Money received from ${l.person}`} className="rounded-lg border border-line bg-surface px-3">
            {l.receipts.map((r) => (
              <li key={r.eventId} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-line py-1.5 text-sm last:border-b-0">
                <span className="min-w-0 flex-1 basis-40 tabular-nums">
                  <span className="font-semibold">{money(r.amountMinor, c)}</span> · {fullDate(r.receivedOn)} into {r.accountName}
                </span>
                {l.status !== "written_off" && (
                  <span className="flex gap-0.5">
                    <Button variant="ghost" size="sm" aria-label={`Edit the money received on ${fullDate(r.receivedOn)}`} onClick={() => onOpen({ kind: "editReceipt", lending: l, receipt: r })}>
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" aria-label={`Remove the money received on ${fullDate(r.receivedOn)}`} onClick={() => onOpen({ kind: "removeReceipt", lending: l, receipt: r })}>
                      Remove
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Nothing received yet.</p>
      )}
      <div className="-ml-2 flex flex-wrap items-center gap-0.5">
        {l.status === "open" && (
          <Button variant="ghost" size="sm" aria-label={`Won't get it back from ${l.person}`} onClick={() => onOpen({ kind: "writeOff", lending: l })}>
            Won&apos;t get it back
          </Button>
        )}
        <Button variant="ghost" size="sm" aria-label={`Edit the money lent to ${l.person}`} onClick={() => onOpen({ kind: "edit", lending: l })}>
          Edit
        </Button>
        {removable ? (
          <Button variant="ghost" size="sm" className="text-danger" aria-label={`Remove the money lent to ${l.person}`} onClick={() => onOpen({ kind: "remove", lending: l })}>
            Remove
          </Button>
        ) : (
          <span className="px-2 text-xs text-muted-foreground">
            {l.status === "written_off" ? "To remove it, undo “won't get it back” and remove the money received first" : "To remove it, remove the money received first"}
          </span>
        )}
      </div>
    </div>
  )
}

/** The dialogs of the box; rendered inside the page's Dialog. */
export function MoneyLentDialogs({
  open,
  accounts,
  today,
  currency,
  onClose,
}: {
  open: LentOpen
  accounts: readonly PayingAccount[]
  today: string
  currency: string
  onClose: () => void
}) {
  const eyebrow = "Money lent"
  switch (open.kind) {
    case "lend":
      return (
        <DialogContent eyebrow={eyebrow} title="Lend money" description="Money you gave someone and expect back." className={TALL_DIALOG}>
          <LendForm accounts={accounts} today={today} currency={currency} onDone={onClose} />
        </DialogContent>
      )
    case "edit":
      return (
        <DialogContent eyebrow={eyebrow} title={`Edit the money lent to ${open.lending.person}`} className={TALL_DIALOG}>
          <EditLendingForm lending={open.lending} accounts={accounts} today={today} onDone={onClose} />
        </DialogContent>
      )
    case "receive":
      return (
        <DialogContent
          eyebrow={eyebrow}
          title={`Received money from ${open.lending.person}`}
          description={`Lent ${money(open.lending.lentMinor, open.lending.currency)}; still owed ${money(open.lending.owedMinor, open.lending.currency)}.`}
        >
          <ReceiveForm lending={open.lending} accounts={accounts} today={today} onDone={onClose} />
        </DialogContent>
      )
    case "editReceipt":
      return (
        <DialogContent eyebrow={open.lending.person} title="Edit money received" description="The entry is replaced; its history stays in Activity.">
          <ReceiveForm lending={open.lending} receipt={open.receipt} accounts={accounts} today={today} onDone={onClose} />
        </DialogContent>
      )
    case "removeReceipt":
      return <RemoveReceipt lending={open.lending} receipt={open.receipt} onDone={onClose} />
    case "writeOff":
      return <WriteOff lending={open.lending} onDone={onClose} />
    case "undo":
      return <UndoWriteOff lending={open.lending} onDone={onClose} />
    case "remove":
      return <RemoveLending lending={open.lending} onDone={onClose} />
  }
}

// Confirms. Each keeps its request key for the dialog's life, so a retry never saves twice.

function WriteOff({ lending: l, onDone }: { lending: Lending; onDone: () => void }) {
  const [key] = useState(newRequestKey)
  return (
    <DialogContent
      eyebrow={l.person}
      title="Won't get it back?"
      description={`${money(l.owedMinor, l.currency)} still owed becomes an expense today, in "Money not returned". You can undo this.`}
    >
      <ConfirmAction label="Won't get it back" pendingLabel="Saving…" destructive action={() => writeOffLendingAction({ lendingId: l.id, idempotencyKey: key })} onDone={onDone} />
    </DialogContent>
  )
}

function UndoWriteOff({ lending: l, onDone }: { lending: Lending; onDone: () => void }) {
  const [key] = useState(newRequestKey)
  return (
    <DialogContent
      eyebrow={l.person}
      title="Undo “won't get it back”?"
      description={`The ${money(l.writtenOffMinor, l.currency)} expense is removed and it's owed to you again.`}
    >
      <ConfirmAction
        label="Undo"
        pendingLabel="Undoing…"
        action={() => voidLendingEventAction({ eventId: l.writeOffEventId ?? "", idempotencyKey: key, kind: "written_off" })}
        onDone={onDone}
      />
    </DialogContent>
  )
}

function RemoveReceipt({ lending: l, receipt: r, onDone }: { lending: Lending; receipt: LentReceipt; onDone: () => void }) {
  const [key] = useState(newRequestKey)
  return (
    <DialogContent
      eyebrow={l.person}
      title="Remove this money received?"
      description={`${money(r.amountMinor, l.currency)} received ${fullDate(r.receivedOn)} into ${r.accountName}. It comes out of that account and is owed to you again.`}
    >
      <ConfirmAction
        label="Remove"
        pendingLabel="Removing…"
        destructive
        action={() => voidLendingEventAction({ eventId: r.eventId, idempotencyKey: key, kind: "received" })}
        onDone={onDone}
      />
    </DialogContent>
  )
}

function RemoveLending({ lending: l, onDone }: { lending: Lending; onDone: () => void }) {
  const [key] = useState(newRequestKey)
  return (
    <DialogContent
      eyebrow={l.person}
      title={`Remove the money lent to ${l.person}?`}
      description={`For an entry made by mistake: ${money(l.lentMinor, l.currency)} goes back into ${l.fromAccountName}. Its history stays in Activity.`}
    >
      <ConfirmAction label="Remove" pendingLabel="Removing…" destructive action={() => removeLendingAction({ lendingId: l.id, idempotencyKey: key })} onDone={onDone} />
    </DialogContent>
  )
}

/** Where a reminder for money lent lands: the Received money dialog of that lending. */
export function lentOpenFor(view: LendingsData | null, lendingId: string | null | undefined): LentOpen | null {
  const lending = lendingId ? view?.lendings.find((l) => l.id === lendingId) : undefined
  return lending && lending.status === "open" ? { kind: "receive", lending } : null
}

