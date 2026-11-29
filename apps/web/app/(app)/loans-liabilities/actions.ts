"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import {
  type CardWriteResult,
  type FormInput,
  type LendingWriteResult,
  type LoanWriteResult,
  type PaymentWriteResult,
  type RevisionPreviewResult,
  type StatutoryWriteResult,
  type WriteResult,
  addBorrowing,
  addCard,
  addLoan,
  addStatutoryDue,
  editLendingMoney,
  editLentReceipt,
  lendMoney,
  receiveLentMoney,
  removeLending,
  updateLending,
  voidLendingEvent,
  writeOffLending,
  deleteStatutoryDue,
  editStatutoryDue,
  setStatutoryDueArchived,
  clearDuePlan,
  deleteBorrowing,
  deleteCard,
  deleteStatement,
  editBorrowing,
  editCard,
  editLiabilityPayment,
  enterStatement,
  linkCardEmi,
  payCard,
  repayBorrowing,
  setBorrowingArchived,
  setBorrowingReturnPlan,
  setCardArchived,
  voidLiabilityPayment,
  deleteLoan,
  editDuePayment,
  payDueItem,
  previewLoanRevision,
  reviseLoan,
  planDueItem,
  setLoanArchived,
  voidDuePayment,
} from "@fin-creador/api"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"

// Thin wrappers around the shared loan, card, borrowing and money-lent writers in packages/api. They run as the signed-in user
// (RLS); the shared code validates every input and the database checks it again.

const PATH = "/loans-liabilities"

async function client() {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) redirect(`/sign-in?next=${encodeURIComponent(PATH)}`)
  return supabase
}

/** Only the known fields, as strings (server actions take any value a client sends). */
function fields(input: unknown, names: readonly string[]): FormInput {
  const record = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {}
  return Object.fromEntries(names.map((n) => [n, typeof record[n] === "string" ? (record[n] as string) : ""]))
}

function refreshed<R extends { status: "success" | "error" }>(result: R): R {
  if (result.status === "success") {
    revalidatePath(PATH)
    revalidatePath("/")
    revalidatePath("/transactions")
    revalidatePath("/income")
  }
  return result
}

const LOAN_FIELDS = [
  "loanType", "typeOther", "lender", "nickname", "sanctioned", "disbursed", "rate", "rateKind", "tenureMonths", "startMode",
  "outstanding", "remainingMonths", "nextDueDate", "thisMonthPaid", "firstEmiDate", "moratoriumMonths", "moratoriumInterest", "emi", "idempotencyKey",
] as const

export async function addLoanAction(input: unknown): Promise<LoanWriteResult> {
  return refreshed(await addLoan(await client(), fields(input, LOAN_FIELDS)))
}

const REVISE_FIELDS = ["loanId", ...LOAN_FIELDS] as const

/** What saving a corrected loan would do (writes nothing). */
export async function previewLoanRevisionAction(input: unknown): Promise<RevisionPreviewResult> {
  return previewLoanRevision(await client(), fields(input, REVISE_FIELDS))
}

/** Corrects a loan's terms through revise_loan, once per request key. */
export async function reviseLoanAction(input: unknown): Promise<LoanWriteResult> {
  return refreshed(await reviseLoan(await client(), fields(input, REVISE_FIELDS)))
}

const loanRef = z.object({ loanId: z.uuid(), archived: z.boolean() })

export async function setLoanArchivedAction(input: unknown): Promise<WriteResult> {
  const r = loanRef.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that loan." }
  return refreshed(await setLoanArchived(await client(), r.data))
}

const loanId = z.object({ loanId: z.uuid() })

/** Permanent delete of an archived loan with no payments (the database refuses any other). */
export async function deleteLoanAction(input: unknown): Promise<WriteResult> {
  const r = loanId.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that loan." }
  return refreshed(await deleteLoan(await client(), r.data))
}

const PAY_FIELDS = ["dueItemId", "accountId", "paidOn", "principal", "interest", "fees", "allowShortfall", "idempotencyKey"] as const

export async function payDueItemAction(input: unknown): Promise<PaymentWriteResult> {
  return refreshed(await payDueItem(await client(), fields(input, PAY_FIELDS)))
}

export async function editDuePaymentAction(input: unknown): Promise<PaymentWriteResult> {
  return refreshed(await editDuePayment(await client(), fields(input, ["paymentId", ...PAY_FIELDS])))
}

const voidInput = z.object({ paymentId: z.uuid(), idempotencyKey: z.uuid(), reason: z.string().max(200).optional() })

export async function voidDuePaymentAction(input: unknown): Promise<PaymentWriteResult> {
  const r = voidInput.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that payment." }
  return refreshed(await voidDuePayment(await client(), r.data))
}

export async function planDueItemAction(input: unknown): Promise<WriteResult> {
  return refreshed(await planDueItem(await client(), fields(input, ["dueItemId", "accountId", "plannedOn"])))
}

const dueRef = z.object({ dueItemId: z.uuid() })

export async function clearDuePlanAction(input: unknown): Promise<WriteResult> {
  const r = dueRef.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that EMI." }
  return refreshed(await clearDuePlan(await client(), r.data))
}

// ---------------------------------------------------------------------------
// Cards, statements and borrowing (8b)
// ---------------------------------------------------------------------------

const CARD_FIELDS = ["issuer", "product", "productOther", "nickname", "limit", "statementDay", "dueDay", "openingOwed", "idempotencyKey"] as const

export async function addCardAction(input: unknown): Promise<CardWriteResult> {
  return refreshed(await addCard(await client(), fields(input, CARD_FIELDS)))
}

export async function editCardAction(input: unknown): Promise<CardWriteResult> {
  return refreshed(await editCard(await client(), fields(input, ["cardId", "issuer", "product", "productOther", "nickname", "limit", "statementDay", "dueDay"])))
}

const cardRef = z.object({ cardId: z.uuid(), archived: z.boolean(), currency: z.string().regex(/^[A-Z]{3}$/).optional() })

export async function setCardArchivedAction(input: unknown): Promise<WriteResult> {
  const r = cardRef.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that card." }
  return refreshed(await setCardArchived(await client(), r.data))
}

const cardId = z.object({ cardId: z.uuid() })

export async function deleteCardAction(input: unknown): Promise<WriteResult> {
  const r = cardId.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that card." }
  return refreshed(await deleteCard(await client(), r.data))
}

const linkInput = z.object({ loanId: z.uuid(), cardId: z.uuid().nullable() })

export async function linkCardEmiAction(input: unknown): Promise<WriteResult> {
  const r = linkInput.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that EMI." }
  return refreshed(await linkCardEmi(await client(), r.data))
}

const STATEMENT_FIELDS = ["cardId", "statementDate", "dueDate", "total", "minimum", "emiIncluded", "differenceCategoryId", "idempotencyKey"] as const

export async function enterStatementAction(input: unknown): Promise<CardWriteResult> {
  return refreshed(await enterStatement(await client(), fields(input, STATEMENT_FIELDS)))
}

const statementId = z.object({ statementId: z.uuid() })

export async function deleteStatementAction(input: unknown): Promise<WriteResult> {
  const r = statementId.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that statement." }
  return refreshed(await deleteStatement(await client(), r.data))
}

export async function payCardAction(input: unknown): Promise<CardWriteResult> {
  return refreshed(await payCard(await client(), fields(input, ["cardId", "accountId", "paidOn", "amount", "allowShortfall", "idempotencyKey"])))
}

const LIABILITY_PAY_FIELDS = ["paymentId", "accountId", "paidOn", "amount", "principal", "interest", "allowShortfall", "idempotencyKey"] as const

export async function editLiabilityPaymentAction(input: unknown): Promise<CardWriteResult> {
  return refreshed(await editLiabilityPayment(await client(), fields(input, LIABILITY_PAY_FIELDS)))
}

const voidLiability = z.object({
  paymentId: z.uuid(),
  idempotencyKey: z.uuid(),
  reason: z.string().max(200).optional(),
  subject: z.enum(["card", "borrowing"]).optional(),
})

export async function voidLiabilityPaymentAction(input: unknown): Promise<WriteResult> {
  const r = voidLiability.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that payment." }
  return refreshed(await voidLiabilityPayment(await client(), r.data))
}

const RETURN_PLAN_FIELDS = ["sameAsBorrowed", "amountToReturn", "returnOn", "returnPlan", "instalments", "payFromAccountId"] as const
const BORROWING_FIELDS = ["lender", "relationship", "reason", "amount", "received", "accountId", "receivedOn", ...RETURN_PLAN_FIELDS, "idempotencyKey"] as const

export async function addBorrowingAction(input: unknown): Promise<CardWriteResult> {
  return refreshed(await addBorrowing(await client(), fields(input, BORROWING_FIELDS)))
}

export async function repayBorrowingAction(input: unknown): Promise<CardWriteResult> {
  return refreshed(await repayBorrowing(await client(), fields(input, ["borrowingId", "accountId", "paidOn", "principal", "interest", "allowShortfall", "idempotencyKey"])))
}

export async function editBorrowingAction(input: unknown): Promise<CardWriteResult> {
  return refreshed(await editBorrowing(await client(), fields(input, ["borrowingId", "lender", "relationship", "reason"])))
}

export async function setBorrowingReturnPlanAction(input: unknown): Promise<WriteResult> {
  return refreshed(await setBorrowingReturnPlan(await client(), fields(input, ["borrowingId", ...RETURN_PLAN_FIELDS])))
}

const borrowingRef = z.object({ borrowingId: z.uuid(), archived: z.boolean(), currency: z.string().regex(/^[A-Z]{3}$/).optional() })

export async function setBorrowingArchivedAction(input: unknown): Promise<WriteResult> {
  const r = borrowingRef.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that borrowing." }
  return refreshed(await setBorrowingArchived(await client(), r.data))
}

const borrowingId = z.object({ borrowingId: z.uuid() })

export async function deleteBorrowingAction(input: unknown): Promise<WriteResult> {
  const r = borrowingId.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that borrowing." }
  return refreshed(await deleteBorrowing(await client(), r.data))
}

// ---------------------------------------------------------------------------
// Statutory dues (8d); paying them uses payDueItemAction and the other due-item actions
// ---------------------------------------------------------------------------

const DUE_FIELDS = ["amount", "dueDate", "description", "vehicleKind", "issuedState", "issuedCity", "payFromAccountId"] as const

export async function addStatutoryDueAction(input: unknown): Promise<StatutoryWriteResult> {
  return refreshed(await addStatutoryDue(await client(), fields(input, ["dueType", ...DUE_FIELDS, "idempotencyKey"])))
}

export async function editStatutoryDueAction(input: unknown): Promise<StatutoryWriteResult> {
  return refreshed(await editStatutoryDue(await client(), fields(input, ["statutoryDueId", ...DUE_FIELDS])))
}

const statutoryRef = z.object({ statutoryDueId: z.uuid(), archived: z.boolean(), currency: z.string().regex(/^[A-Z]{3}$/).optional() })

export async function setStatutoryDueArchivedAction(input: unknown): Promise<StatutoryWriteResult> {
  const r = statutoryRef.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that due." }
  return refreshed(await setStatutoryDueArchived(await client(), r.data))
}

const statutoryId = z.object({ statutoryDueId: z.uuid() })

export async function deleteStatutoryDueAction(input: unknown): Promise<WriteResult> {
  const r = statutoryId.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that due." }
  return refreshed(await deleteStatutoryDue(await client(), r.data))
}

// ---------------------------------------------------------------------------
// Money lent (migration 20261129120000_money_lent.sql)
// ---------------------------------------------------------------------------

/** Lending moves money between accounts, so Activity and Reports refresh too. */
function lentRefreshed<R extends { status: "success" | "error" }>(result: R): R {
  if (result.status === "success") revalidatePath("/reports")
  return refreshed(result)
}

export async function lendMoneyAction(input: unknown): Promise<LendingWriteResult> {
  return lentRefreshed(await lendMoney(await client(), fields(input, ["person", "amount", "accountId", "lentOn", "expectedOn", "note", "allowShortfall", "idempotencyKey"])))
}

/**
 * Edit: the person, return date and note (update_lending) and, when changed, the amount, date
 * or account (edit_lending_money: the entry is replaced). The money part runs first unless the
 * new lending date is after the current return date (then the new return date must be saved first).
 */
export async function editLendingAction(input: unknown): Promise<LendingWriteResult> {
  const f = fields(input, ["lendingId", "person", "expectedOn", "note", "amount", "accountId", "lentOn", "allowShortfall", "idempotencyKey", "changeDetails", "changeMoney", "currentExpectedOn"])
  const supabase = await client()
  const details = () => updateLending(supabase, f)
  const money = () => editLendingMoney(supabase, f)
  const steps = [f.changeMoney === "true" ? money : null, f.changeDetails === "true" ? details : null].filter((s) => s !== null)
  if (f.currentExpectedOn && (f.lentOn ?? "") > f.currentExpectedOn) steps.reverse()
  if (steps.length === 0) return { status: "error", message: "Nothing has changed." }
  let result: LendingWriteResult = { status: "error", message: "Nothing has changed." }
  for (const step of steps) {
    result = await step()
    if (result.status !== "success") break
  }
  return lentRefreshed(result)
}

export async function receiveLentMoneyAction(input: unknown): Promise<LendingWriteResult> {
  return lentRefreshed(await receiveLentMoney(await client(), fields(input, ["lendingId", "amount", "accountId", "receivedOn", "idempotencyKey"])))
}

export async function editLentReceiptAction(input: unknown): Promise<LendingWriteResult> {
  return lentRefreshed(await editLentReceipt(await client(), fields(input, ["eventId", "amount", "accountId", "receivedOn", "idempotencyKey"])))
}

const lendingKey = z.object({ lendingId: z.uuid(), idempotencyKey: z.uuid() })

/** "Won't get it back": what is still owed becomes an expense today. */
export async function writeOffLendingAction(input: unknown): Promise<LendingWriteResult> {
  const r = lendingKey.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that entry." }
  return lentRefreshed(await writeOffLending(await client(), r.data))
}

const lendingEventVoid = z.object({ eventId: z.uuid(), idempotencyKey: z.uuid(), kind: z.enum(["received", "written_off"]), reason: z.string().max(200).optional() })

/** Removes money received, or undoes "won't get it back". */
export async function voidLendingEventAction(input: unknown): Promise<LendingWriteResult> {
  const r = lendingEventVoid.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that entry." }
  return lentRefreshed(await voidLendingEvent(await client(), r.data))
}

const lendingRemove = lendingKey.extend({ reason: z.string().max(200).optional() })

/** Removes a lending entered by mistake (nothing received or written off). */
export async function removeLendingAction(input: unknown): Promise<LendingWriteResult> {
  const r = lendingRemove.safeParse(input)
  if (!r.success) return { status: "error", message: "We couldn't find that entry." }
  return lentRefreshed(await removeLending(await client(), r.data))
}
