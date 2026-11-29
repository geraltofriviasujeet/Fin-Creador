import { type LoansView, buildLoansView, loadLoansData } from "@fin-creador/api";
import { useCallback } from "react";
import { getSupabase } from "./supabase";
import { useLoaded } from "./use-loaded";

// Loans & dues on the phone (Sprint 13c PR 4a): the web Loans & Liabilities page's loader and
// view (packages/api/src/loans), so every figure is the web's. In memory only, read on each visit.

export const LOANS_ERROR = "We couldn't load your loans. Please try again.";

export function useLoansView() {
  const load = useCallback(async () => {
    const r = await loadLoansData(getSupabase());
    return r.ok ? { ok: true as const, data: buildLoansView(r.data) } : r;
  }, []);
  return useLoaded<LoansView>(load, LOANS_ERROR);
}

/** A loan's own screen. */
export const loanHref = (loanId: string) => ({ pathname: "/loan" as const, params: { id: loanId } });

/** The loan sheet: add, edit (reviewed before saving), archive, delete or link to a card. */
export function loanSheet(action: "add" | "edit" | "archive" | "delete" | "link", loanId?: string) {
  return { pathname: "/sheets/loan" as const, params: loanId ? { action, id: loanId } : { action } };
}

/** The Pay sheet: pay or plan an EMI, change or void a payment. */
export function paySheet(action: "pay" | "later" | "edit" | "void", dueItemId: string) {
  return { pathname: "/sheets/loan-pay" as const, params: { action, id: dueItemId } };
}

/** Where a loan or due item lives in the view (active or archived). */
export function findLoan(view: LoansView, loanId: string | undefined) {
  return loanId ? [...view.loans, ...view.archived].find((l) => l.loan.id === loanId) : undefined;
}

export function findDue(view: LoansView, dueItemId: string | undefined) {
  if (!dueItemId) return undefined;
  for (const loan of [...view.loans, ...view.archived]) {
    const item = loan.items.find((d) => d.id === dueItemId);
    if (item) return { loan, item };
  }
  return undefined;
}

/** Money lent (13c PR 4b): one sheet for lend, money received, edit, "won't get it back" and remove. */
export type LentAction = "lend" | "receive" | "edit" | "editReceipt" | "removeReceipt" | "writeOff" | "undo" | "remove";

export function lentSheet(action: LentAction, lendingId?: string, eventId?: string) {
  const params: Record<string, string> = { action };
  if (lendingId) params.id = lendingId;
  if (eventId) params.event = eventId;
  return { pathname: "/sheets/lent" as const, params };
}

/** Cards (13c PR 5): add, edit, enter or delete a statement, archive, delete. */
export type CardAction = "add" | "edit" | "statement" | "deleteStatement" | "archive" | "delete";

export function cardSheet(action: CardAction, cardId?: string, statementId?: string) {
  const params: Record<string, string> = { action };
  if (cardId) params.id = cardId;
  if (statementId) params.statement = statementId;
  return { pathname: "/sheets/card" as const, params };
}

/** Money borrowed (13c PR 5): add, details, return plan, archive, delete. */
export type BorrowingAction = "add" | "details" | "returnPlan" | "archive" | "delete";

export function borrowingSheet(action: BorrowingAction, borrowingId?: string) {
  return { pathname: "/sheets/borrowing" as const, params: borrowingId ? { action, id: borrowingId } : { action } };
}

/** Tax and other statutory dues (13c PR 5): add, edit, archive, delete. */
export type StatutoryAction = "add" | "edit" | "archive" | "delete";

export function statutorySheet(action: StatutoryAction, statutoryDueId?: string) {
  return { pathname: "/sheets/statutory" as const, params: statutoryDueId ? { action, id: statutoryDueId } : { action } };
}

/** What the shared Pay sheet pays besides a loan EMI (13c PR 5). */
export type PayKind = "card" | "borrowing" | "statutory";

/**
 * The shared Pay sheet for a card bill, a borrowing repayment or a statutory due: pay, will pay
 * later, change or void a payment. `id` is the card, borrowing or statutory due; `due` a
 * borrowing instalment; `payment` the payment to change or void.
 */
export function duePaySheet(kind: PayKind, action: "pay" | "later" | "edit" | "void", id: string, extra: { due?: string; payment?: string } = {}) {
  const params: Record<string, string> = { kind, action, id };
  if (extra.due) params.due = extra.due;
  if (extra.payment) params.payment = extra.payment;
  return { pathname: "/sheets/loan-pay" as const, params };
}

export function findCard(view: LoansView, cardId: string | undefined) {
  const st = view.shortTerm;
  return cardId && st ? [...st.cards, ...st.archivedCards].find((c) => c.card.id === cardId) : undefined;
}

export function findBorrowing(view: LoansView, borrowingId: string | undefined) {
  const st = view.shortTerm;
  return borrowingId && st ? [...st.borrowings, ...st.archivedBorrowings].find((b) => b.borrowing.id === borrowingId) : undefined;
}

export function findStatutory(view: LoansView, statutoryDueId: string | undefined) {
  const s = view.statutory;
  return statutoryDueId && s ? [...s.dues, ...s.archived].find((d) => d.due.id === statutoryDueId) : undefined;
}
