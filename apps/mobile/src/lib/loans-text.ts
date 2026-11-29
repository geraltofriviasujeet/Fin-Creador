import { type DueItem, type LoanBadge, type LoanItem, type PaymentRecord, LOAN_BADGE_LABEL } from "@fin-creador/api";
import { addMinor } from "@fin-creador/domain";

// Words and figures for Loans & dues on the phone (Sprint 13c PR 4a). The figures come from the
// web's view (buildLoansView); this only arranges them. No Intl (Hermes): the rate is written
// out with integer arithmetic.

export type LoanTagTone = "neutral" | "caution" | "danger";

/** The loan's status in words, as the web's badge; red only when overdue. */
export function loanBadgeTag(badge: LoanBadge): { label: string; tone: LoanTagTone } {
  return { label: LOAN_BADGE_LABEL[badge], tone: badge === "overdue" ? "danger" : badge === "due" ? "caution" : "neutral" };
}

/** 850 → "8.5%" and 1000 → "10%" (no Intl). */
export function ratePercent(bps: number): string {
  return `${bpsToInput(bps)}%`;
}

/** 850 → "8.5" (a stored rate shown for editing). */
export function bpsToInput(bps: number): string {
  const fraction = String(bps % 100).padStart(2, "0").replace(/0+$/, "");
  return fraction ? `${Math.floor(bps / 100)}.${fraction}` : String(Math.floor(bps / 100));
}

/** EMIs paid of all the loan's EMIs (interest-only months left out), for the "EMIs paid" bar. */
export function emisPaid(item: Pick<LoanItem, "items">): { paid: number; total: number } {
  const emis = item.items.filter((d) => d.kind === "loan_emi" && !d.notNeeded);
  return { paid: emis.filter((d) => d.status === "paid").length, total: emis.length };
}

/** "12 of 60 EMIs paid". */
export function emisPaidText({ paid, total }: { paid: number; total: number }): string {
  return `${paid} of ${total} ${total === 1 ? "EMI" : "EMIs"} paid`;
}

/** What the next EMI row says: the amount due now (the offered split), else the schedule amount. */
export const dueAmount = (d: Pick<DueItem, "split" | "amountMinor">) => d.split?.totalMinor ?? d.amountMinor;

/** Pay from the schedule: the next EMI and any overdue one; archived loans take no payments. */
export function payableIds(item: Pick<LoanItem, "loan" | "items" | "next">, today: string): Set<string> {
  if (item.loan.archivedAt !== null) return new Set();
  return new Set(item.items.filter((d) => d.status === "pending" && !d.notNeeded && (d.id === item.next?.id || d.dueDate < today)).map((d) => d.id));
}

export type PayEffect = {
  /** The paying account: its balance now (with an edited payment's old total back in it) and after. */
  accountBeforeMinor: number;
  accountAfterMinor: number;
  /** What the loan owes now and after: principal moves to the loan; interest and fees are expenses. */
  owedBeforeMinor: number;
  owedAfterMinor: number;
};

/**
 * Before → after for the Pay sheet. Changing a payment puts its old total back in its account and
 * its old principal back on the loan first, as the writer voids and posts it again. The first EMI
 * paid also adds any moratorium interest still waiting to the loan (`pendingCapitalisedMinor`).
 */
export function payEffect(input: {
  balanceMinor: number;
  accountId: string;
  item: Pick<DueItem, "kind">;
  loan: Pick<LoanItem, "outstandingMinor" | "pendingCapitalisedMinor">;
  principalMinor: number;
  totalMinor: number;
  payment?: Pick<PaymentRecord, "accountId" | "principalMinor" | "interestMinor" | "feesMinor"> | null;
}): PayEffect {
  const { payment } = input;
  const oldTotal = payment ? addMinor(payment.principalMinor, payment.interestMinor, payment.feesMinor) : 0;
  const accountBeforeMinor = addMinor(input.balanceMinor, payment && payment.accountId === input.accountId ? oldTotal : 0);
  const capitalised = !payment && input.item.kind === "loan_emi" ? input.loan.pendingCapitalisedMinor : 0;
  const owedBeforeMinor = addMinor(input.loan.outstandingMinor, payment ? payment.principalMinor : 0, capitalised);
  return {
    accountBeforeMinor,
    accountAfterMinor: accountBeforeMinor - input.totalMinor,
    owedBeforeMinor,
    owedAfterMinor: Math.max(0, owedBeforeMinor - input.principalMinor),
  };
}
