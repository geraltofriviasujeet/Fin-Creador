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
