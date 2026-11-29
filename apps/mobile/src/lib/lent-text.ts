import { type Lending, type LentReceipt, LENDING_TAG_LABEL, fullDate, lendingTag, money } from "@fin-creador/api";
import type { TagTone } from "@/components/ds/surfaces";

// Words for Money lent on the phone (13c PR 4b): the web's box (apps/web/components/lending),
// same wording. Pure and Hermes-safe: dates through fullDate, money through packages/domain.

export const OWED_NOTE = "Not in Total available; counted in net worth";
export const LEND_HINT = "Choose another account, or lend anyway if you will add money first.";

/** Settled, Won't get back, Overdue (after the return date) or Due soon (7 days); none otherwise. */
export function lentTag(l: Lending, today: string): { label: string; tone: TagTone } | null {
  if (l.status === "settled") return { label: "Settled", tone: "positive" };
  if (l.status === "written_off") return { label: "Won't get back", tone: "neutral" };
  const tag = lendingTag(l, today);
  return tag ? { label: LENDING_TAG_LABEL[tag], tone: tag === "overdue" ? "danger" : "neutral" } : null;
}

/** "Lent ₹5,000 from HDFC Bank on 9 Nov 2026." */
export const lentFromLine = (l: Lending) => `Lent ${money(l.lentMinor, l.currency)} from ${l.fromAccountName} on ${fullDate(l.lentOn)}.`;

/** "₹2,000 · 12 Nov 2026 into HDFC Bank" */
export const receiptLine = (r: LentReceipt, currency: string) => `${money(r.amountMinor, currency)} · ${fullDate(r.receivedOn)} into ${r.accountName}`;

/** The note under a written-off row: when, and what became spending. */
export function writtenOffLine(l: Lending): string {
  return `Marked “won't get it back”${l.writtenOffOn ? ` on ${fullDate(l.writtenOffOn)}` : ""}: ${money(l.writtenOffMinor, l.currency)} counted as spending.`;
}

/** Why Remove isn't offered: money came back, or "won't get it back" stands. */
export function removeBlockedText(l: Lending): string | null {
  if (l.receipts.length === 0 && l.status !== "written_off") return null;
  return l.status === "written_off"
    ? "To remove it, undo “won't get it back” and remove the money received first"
    : "To remove it, remove the money received first";
}
