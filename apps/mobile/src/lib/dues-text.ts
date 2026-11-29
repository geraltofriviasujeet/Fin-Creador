import {
  BORROWING_BADGE_LABEL,
  type BorrowingItem,
  type CardBill,
  type CardItem,
  type LiabilityPaymentLine,
  type StatutoryItem,
  cardBadgeText,
  fullDate,
  money,
  statutoryBadgeText,
} from "@fin-creador/api";
import { addMinor } from "@fin-creador/domain";
import { BORROWING_RELATIONSHIP_OPTIONS, STATUTORY_VEHICLE_OPTIONS } from "@fin-creador/schemas";
import type { TagTone } from "@/components/ds/surfaces";

// Words for cards, money borrowed and statutory dues on the phone (13c PR 5). The figures come
// from the web's views (buildShortTermView, buildStatutoryView); this only arranges them, with
// the web's wording (apps/web/components/cards/short-term.tsx, components/statutory). No Intl.

export type DueTag = { label: string; tone: TagTone };

/** The card's badge as the web words it; red only when overdue, green when paid. */
export function cardTag(item: Pick<CardItem, "badge" | "latestBill" | "card">): DueTag {
  const tone: TagTone = item.badge === "overdue" ? "danger" : item.badge === "paid" ? "positive" : item.badge === "no_bill" ? "neutral" : "caution";
  return { label: cardBadgeText(item), tone };
}

export function borrowingTag(item: Pick<BorrowingItem, "badge">): DueTag {
  const tone: TagTone = item.badge === "overdue" ? "danger" : item.badge === "repaid" ? "positive" : item.badge === "due" ? "caution" : "neutral";
  return { label: BORROWING_BADGE_LABEL[item.badge], tone };
}

export function statutoryTag(item: Pick<StatutoryItem, "badge" | "leftMinor" | "paidMinor" | "due">): DueTag {
  const tone: TagTone = item.badge === "overdue" ? "danger" : item.badge === "paid" ? "positive" : "caution";
  return { label: statutoryBadgeText(item), tone };
}

/** "42% of ₹1,00,000"; floor, as the web's meter. */
export function limitUsedText(item: Pick<CardItem, "utilisation" | "card">): string {
  return `${Math.floor(item.utilisation.bps / 100)}% of ${money(item.card.limitMinor, item.card.currency)}`;
}

/** "Near limit" (80% or more) or "Over limit"; nothing below. */
export function limitLevelText(item: Pick<CardItem, "utilisation">): string | null {
  return item.utilisation.level === "over" ? "Over limit" : item.utilisation.level === "high" ? "Near limit" : null;
}

/** Card's subtitle: "Credit card" when named after the issuer, else "<issuer> · credit card". */
export const cardSubtitle = (item: Pick<CardItem, "name" | "card">) => (item.name === item.card.issuer ? "Credit card" : `${item.card.issuer} · credit card`);

/** What is left of the bill's minimum, at most what the card owes (the web's Pay card "Minimum"). */
export function minimumLeftMinor(bill: Pick<CardBill, "minimumDueMinor" | "paidMinor"> | null, owedMinor: number): number {
  if (!bill?.minimumDueMinor) return 0;
  return Math.min(Math.max(addMinor(bill.minimumDueMinor, -bill.paidMinor), 0), owedMinor);
}

/** "Bill ₹12,000, due 5 Dec 2026; ₹2,000 paid so far." or "You owe ₹6,000." */
export function cardPayIntro(item: Pick<CardItem, "pendingBill" | "owedMinor" | "card">): string {
  const c = item.card.currency;
  const bill = item.pendingBill;
  if (!bill) return `You owe ${money(item.owedMinor, c)}.`;
  return `Bill ${money(bill.amountDueMinor, c)}, due ${fullDate(bill.dueDate)}${bill.paidMinor > 0 ? `; ${money(bill.paidMinor, c)} paid so far` : ""}.`;
}

const RELATIONSHIP_LABEL = Object.fromEntries(BORROWING_RELATIONSHIP_OPTIONS.map((o) => [o.value, o.label])) as Record<string, string>;

/** "Friends · Bike repair", or "Borrowed" when nothing is said. */
export function borrowingSubtitle(b: Pick<BorrowingItem["borrowing"], "relationship" | "reason">): string {
  return [b.relationship ? RELATIONSHIP_LABEL[b.relationship] : "Borrowed", b.reason].filter(Boolean).join(" · ");
}

/** "3 monthly instalments from 5 Dec 2026", "One-time settlement on 5 Dec 2026" or "No return date". */
export function returnPlanText(b: Pick<BorrowingItem["borrowing"], "returnOn" | "returnPlan" | "instalmentCount">): string {
  if (!b.returnOn) return "No return date";
  if (b.returnPlan === "instalments") return `${b.instalmentCount} monthly instalments from ${fullDate(b.returnOn)}`;
  return `One-time settlement on ${fullDate(b.returnOn)}`;
}

/** The next due line: "Instalment 2 of 3: ₹1,000 due 5 Jan 2027", "All instalments paid" or "No return date". */
export function borrowingDueText(item: Pick<BorrowingItem, "borrowing" | "due">): string {
  const { borrowing: b, due } = item;
  const pending = due?.status === "pending" ? due : null;
  if (pending) {
    const prefix = b.returnPlan === "instalments" ? `Instalment ${pending.seq} of ${b.instalmentCount}: ` : "";
    return `${prefix}${money(pending.remainingMinor, b.currency)} due ${fullDate(pending.dueDate)}`;
  }
  return due ? "All instalments paid" : "No return date";
}

const VEHICLE_LABEL = Object.fromEntries(STATUTORY_VEHICLE_OPTIONS.map((o) => [o.value, o.label])) as Record<string, string>;

export const vehicleLabel = (kind: string | null) => (kind ? (VEHICLE_LABEL[kind] ?? null) : null);

/** "Fine · Two-wheeler · Pune"; the type when the name isn't it. */
export function statutorySubtitle(d: Pick<StatutoryItem, "typeLabel" | "name" | "due">): string {
  const parts: (string | null | undefined)[] = [d.typeLabel === d.name ? null : d.typeLabel];
  if (d.due.dueType === "fine") parts.push(vehicleLabel(d.due.vehicleKind), d.due.issuedCity ?? d.due.issuedState);
  return parts.filter(Boolean).join(" · ") || (d.due.dueType === "fine" ? "Fine" : "Statutory due");
}

/** A payment line: "₹2,000 · 12 Nov 2026 from HDFC Bank · bill · interest ₹50". */
export function paymentLine(p: Pick<LiabilityPaymentLine, "principalMinor" | "interestMinor" | "paidOn" | "accountName"> & { kind?: LiabilityPaymentLine["kind"] }, currency: string, interestWord = "interest"): string {
  return [
    `${money(addMinor(p.principalMinor, p.interestMinor), currency)} · ${fullDate(p.paidOn)} from ${p.accountName}`,
    p.kind === "bill" ? "bill" : null,
    p.interestMinor > 0 ? `${interestWord} ${money(p.interestMinor, currency)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
