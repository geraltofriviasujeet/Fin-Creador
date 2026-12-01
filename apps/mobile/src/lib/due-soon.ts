import type { LoansView, ReminderEntry } from "@fin-creador/api";
import type { Href } from "expo-router";
import { cardSheet, duePaySheet, lentSheet, paySheet } from "./loans-data";

// Due soon on Loans & liabilities (13e PR 3): when it shows and where each row's button goes, as
// the web page's (apps/web/components/loans/due-soon.tsx hasLiabilities, loans-view.tsx dialogFor).

export const DUE_SOON_ACTION: Record<ReminderEntry["source"], string> = { loan: "Pay", card: "Pay", borrowing: "Repay", statutory: "Pay", lent: "Received money" };

/** Whether the person has anything on Loans & liabilities (Due soon shows then), as the web's hasLiabilities. */
export function hasLiabilities(view: LoansView): boolean {
  const s = view.shortTerm;
  return (
    view.loans.length > 0 ||
    (s !== null && (s.cards.length > 0 || s.borrowings.length > 0)) ||
    (view.statutory?.dues.length ?? 0) > 0 ||
    (view.lent?.lendings.some((l) => l.status === "open") ?? false)
  );
}

/** The sheet a reminder's button opens, or null when the reminder has nothing to act on. */
export function reminderHref(r: ReminderEntry): Href | null {
  if (r.loanItem) return paySheet("pay", r.loanItem.id);
  if (r.lendingId) return lentSheet("receive", r.lendingId);
  if (r.cardId) return r.reason === "statement" ? cardSheet("statement", r.cardId) : duePaySheet("card", "pay", r.cardId);
  if (r.borrowingId) return duePaySheet("borrowing", "pay", r.borrowingId, { due: r.id });
  if (r.statutoryDueId) return duePaySheet("statutory", "pay", r.statutoryDueId);
  return null;
}
