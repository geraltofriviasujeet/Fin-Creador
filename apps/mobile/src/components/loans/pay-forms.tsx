import {
  type BorrowingDue,
  type BorrowingItem,
  type CardItem,
  type LiabilityPaymentLine,
  type LoansView,
  type StatutoryItem,
  type StatutoryPaymentLine,
  type WriteResult,
  clearDuePlan,
  editDuePayment,
  editLiabilityPayment,
  fullDate,
  money,
  newRequestKey,
  payCard,
  payDueItem,
  planDueItem,
  repayBorrowing,
} from "@fin-creador/api";
import { STATUTORY_TYPES_WITH_INTEREST, type StatutoryType, addMinor, minorToInputString, parseAmount, shortfallMinor } from "@fin-creador/domain";
import { type PayingAccount, shortfallMessage } from "@fin-creador/schemas";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { BalanceCard, Chip } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { MoneyField } from "@/components/money-field";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { minimumLeftMinor } from "@/lib/dues-text";
import { NETWORK_ERROR } from "@/lib/income-store";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { colors, fontFamily, fontSize, mobile, radius, spacing, text } from "@/theme";

// The Pay sheet's forms for a card bill, money borrowed and a statutory due (13c PR 5), beside the
// loan EMI form (sheets/loan-pay). The web's CardPayForm, RepayForm, statutory PayForm and their
// "Will pay later" and Void dialogs (apps/web/components/cards/forms.tsx,
// components/statutory/statutory.tsx), same fields and wording, plus the paying account and what
// is owed before → after. A shortfall is a warning with "Pay anyway" (the same request key, so it
// is paid once). The shared writers check everything again; a failed save keeps what was typed.

const FAR_DATE = "2199-12-31";
const NO_ACCOUNTS = "Add a bank, cash or other account on the Income screen first.";
const failed = (): WriteResult => ({ status: "error", message: NETWORK_ERROR });

const accountOptions = (accounts: readonly PayingAccount[]) => accounts.map((a) => ({ value: a.id, label: `${a.name} · ${money(a.balanceMinor, a.currency)}` }));
const amountInput = (minor: number, currency: string) => (minor > 0 ? minorToInputString(minor, currency) : "");

/** Saves with "Pay anyway": a server-side shortfall shows once, in the warning. */
function usePay() {
  const { save, busy, fieldErrors, formError } = useSave();
  const [serverShort, setServerShort] = useState<string | null>(null);
  async function pay(write: () => Promise<WriteResult>) {
    const r = await save(() => write().catch(failed));
    if (r.status === "error" && (r as WriteResult & { shortfallMinor?: number }).shortfallMinor) setServerShort(r.fieldErrors?.accountId ?? r.message);
  }
  return { pay, busy, fieldErrors, formError: serverShort ? null : formError, serverShort, clearShort: () => setServerShort(null) };
}

function Shortfall({ warning }: { warning: string }) {
  return (
    <View accessibilityRole="alert" style={styles.warning}>
      <Text style={styles.warningTitle}>{warning}.</Text>
      <Text style={text.bodySmall}>Choose another account, or pay anyway if you will add money first.</Text>
    </View>
  );
}

function Total({ label, minor, currency }: { label: string; minor: number | null; currency: string }) {
  return (
    <View style={styles.total} accessibilityLiveRegion="polite">
      <Text style={text.label}>{label}</Text>
      <Text testID="pay-total" style={styles.totalAmount}>
        {minor === null ? "—" : money(minor, currency)}
      </Text>
    </View>
  );
}

function Submit({ busy, warning, label, onPay }: { busy: boolean; warning: string | null; label: string; onPay: (allowShortfall: boolean) => void }) {
  const router = useRouter();
  return (
    <>
      <Button label={busy ? "Saving…" : warning ? "Pay anyway" : label} fullWidth loading={busy} onPress={() => onPay(Boolean(warning))} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </>
  );
}

// ---------------------------------------------------------------------------
// A card: its pending bill (full, minimum, custom) or any other amount
// ---------------------------------------------------------------------------

type CardMode = "full" | "minimum" | "custom" | "other";

export function CardPayForm({ view, item, payment }: { view: LoansView; item: CardItem; payment?: LiabilityPaymentLine }) {
  const [requestKey] = useState(newRequestKey);
  const c = item.card.currency;
  const accounts = view.accounts.filter((a) => a.currency === c);
  const bill = item.pendingBill;
  const minimumLeft = minimumLeftMinor(bill, item.owedMinor);
  const options: { value: CardMode; label: string }[] =
    payment || !bill
      ? []
      : [
          { value: "full", label: `Full ${money(bill.payDefaultMinor, c)}` },
          ...(minimumLeft > 0 ? [{ value: "minimum" as const, label: `Minimum ${money(minimumLeft, c)}` }] : []),
          { value: "custom", label: "Custom" },
          { value: "other", label: "Other amount" },
        ];
  const [mode, setMode] = useState<CardMode>(payment ? (payment.kind === "bill" ? "custom" : "other") : bill ? "full" : "other");
  const preset = mode === "full" && bill ? bill.payDefaultMinor : mode === "minimum" ? minimumLeft : null;
  const [values, setValues] = useState({
    accountId: payment?.accountId ?? bill?.plannedAccountId ?? accounts[0]?.id ?? "",
    paidOn: payment?.paidOn ?? view.today,
    amount: amountInput(payment ? payment.principalMinor : (bill?.payDefaultMinor ?? 0), c),
  });
  const { pay, busy, fieldErrors: errors, formError, serverShort, clearShort } = usePay();
  const set = (name: keyof typeof values) => (value: string) => {
    clearShort();
    setValues((v) => ({ ...v, [name]: value }));
  };
  if (accounts.length === 0) return <FormMessage tone="info" message={NO_ACCOUNTS} />;

  const parsed = parseAmount(values.amount, c);
  const amountMinor = preset ?? (parsed.ok ? parsed.minor : null);
  const account = accounts.find((a) => a.id === values.accountId);
  const before = account ? addMinor(account.balanceMinor, payment && payment.accountId === account.id ? payment.principalMinor : 0) : null;
  const short = amountMinor !== null && before !== null ? shortfallMinor(before, amountMinor) : 0;
  const warning = serverShort ?? (short > 0 && account ? shortfallMessage(short, account.name, c, "this card") : null);
  const owedBefore = addMinor(item.owedMinor, payment?.principalMinor ?? 0);
  const viaBill = payment ? payment.kind === "bill" : mode !== "other";

  function submit(allowShortfall: boolean) {
    const amount = amountMinor !== null ? minorToInputString(amountMinor, c) : values.amount;
    const common = { accountId: values.accountId, paidOn: values.paidOn, allowShortfall: allowShortfall ? "true" : "", idempotencyKey: requestKey };
    void pay(() => {
      if (payment) {
        return payment.kind === "bill"
          ? editDuePayment(getSupabase(), { ...common, paymentId: payment.id, principal: amount, interest: "", fees: "" })
          : editLiabilityPayment(getSupabase(), { ...common, paymentId: payment.id, amount });
      }
      return viaBill && bill
        ? payDueItem(getSupabase(), { ...common, dueItemId: bill.id, principal: amount, interest: "", fees: "" })
        : payCard(getSupabase(), { ...common, cardId: item.card.id, amount });
    });
  }

  return (
    <View testID="card-pay-form" style={styles.gap}>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      {options.length > 0 ? (
        <>
          <Text style={text.label}>Pay</Text>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Pay">
            {options.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                selected={mode === o.value}
                onPress={() => {
                  clearShort();
                  setMode(o.value);
                }}
              />
            ))}
          </View>
          <Text style={text.caption}>
            {mode === "other"
              ? "Any amount up to what you owe. The bill stays open until payments from its statement date cover it."
              : "Paying the bill closes it; anything not paid stays owed on the card."}
          </Text>
        </>
      ) : null}
      <SelectField
        label="Paid from"
        value={values.accountId}
        options={accountOptions(accounts)}
        onChange={set("accountId")}
        hint="Bank, cash and other accounts, with balances"
        error={serverShort ? undefined : errors.accountId}
        searchPlaceholder="Search accounts"
      />
      <DateField label="Paid on" value={values.paidOn} max={view.today} onChange={set("paidOn")} error={errors.paidOn} />
      {preset === null ? (
        <MoneyField label="Amount" value={values.amount} onChange={set("amount")} currency={c} error={errors.amount ?? errors.principal} hint={`You owe ${money(owedBefore, c)} on this card`} />
      ) : null}
      <Text style={text.caption}>A card payment moves money to the card. It isn&apos;t an expense: the purchases already are.</Text>
      <Total label="Paying" minor={amountMinor} currency={c} />
      {account && before !== null && amountMinor !== null ? (
        <>
          <BalanceCard title="Paid from" account={account.name} beforeMinor={before} afterMinor={before - amountMinor} currency={c} />
          <BalanceCard title="Card owed" account={item.name} beforeMinor={owedBefore} afterMinor={Math.max(0, owedBefore - amountMinor)} currency={c} />
        </>
      ) : null}
      {warning ? <Shortfall warning={warning} /> : null}
      <Submit busy={busy} warning={warning} label={payment ? "Save payment" : "Pay"} onPay={submit} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Money borrowed: any amount, or one instalment, split into what is repaid and interest
// ---------------------------------------------------------------------------

export function RepayForm({ view, item, due, payment }: { view: LoansView; item: BorrowingItem; due?: BorrowingDue; payment?: LiabilityPaymentLine }) {
  const [requestKey] = useState(newRequestKey);
  const c = item.borrowing.currency;
  const accounts = view.accounts.filter((a) => a.currency === c);
  const usable = (id: string | null | undefined) => (id && accounts.some((a) => a.id === id) ? id : null);
  const wanted = due ? (due.plannedAccountId ?? due.payFromAccountId) : null;
  const gone = !payment && wanted !== null && !usable(wanted);
  const [values, setValues] = useState({
    accountId: payment?.accountId ?? (due ? (usable(wanted) ?? (gone ? "" : (accounts[0]?.id ?? ""))) : (usable(item.due?.plannedAccountId) ?? accounts[0]?.id ?? "")),
    paidOn: payment?.paidOn ?? view.today,
    principal: amountInput(payment?.principalMinor ?? (due ? due.remainingPrincipalMinor : item.owedMinor), c),
    interest: amountInput(payment ? payment.interestMinor : (due?.remainingInterestMinor ?? 0), c),
  });
  const { pay, busy, fieldErrors: errors, formError, serverShort, clearShort } = usePay();
  const set = (name: keyof typeof values) => (value: string) => {
    clearShort();
    setValues((v) => ({ ...v, [name]: value }));
  };
  if (accounts.length === 0) return <FormMessage tone="info" message={NO_ACCOUNTS} />;

  const parts = [values.principal, values.interest].map((v) => parseAmount(v || "0", c, { allowZero: true }));
  const minor = parts.map((p) => (p.ok ? p.minor : 0));
  const total = parts.every((p) => p.ok) ? addMinor(...minor) : null;
  const account = accounts.find((a) => a.id === values.accountId);
  const before = account ? addMinor(account.balanceMinor, payment && payment.accountId === account.id ? addMinor(payment.principalMinor, payment.interestMinor) : 0) : null;
  const short = total !== null && before !== null ? shortfallMinor(before, total) : 0;
  const warning = serverShort ?? (short > 0 && account ? shortfallMessage(short, account.name, c, "this repayment") : null);
  const owedBefore = addMinor(item.owedMinor, payment?.principalMinor ?? 0);

  function submit(allowShortfall: boolean) {
    const input = { ...values, allowShortfall: allowShortfall ? "true" : "", idempotencyKey: requestKey };
    void pay(() => (payment ? editLiabilityPayment(getSupabase(), { ...input, paymentId: payment.id }) : repayBorrowing(getSupabase(), { ...input, borrowingId: item.borrowing.id })));
  }

  return (
    <View testID="repay-form" style={styles.gap}>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      {gone ? <FormMessage tone="info" message={`${due?.payFromAccountName ? `${due.payFromAccountName} is archived.` : "The planned account is gone."} Choose the account you paid from.`} /> : null}
      <SelectField
        label="Paid from"
        value={values.accountId}
        options={accountOptions(accounts)}
        onChange={set("accountId")}
        hint="Bank, cash and other accounts, with balances"
        error={serverShort ? undefined : errors.accountId}
        searchPlaceholder="Search accounts"
      />
      <DateField label="Paid on" value={values.paidOn} max={view.today} onChange={set("paidOn")} error={errors.paidOn} />
      <MoneyField label="Repaid" value={values.principal} onChange={set("principal")} currency={c} error={errors.principal} hint={`Still owed ${money(owedBefore, c)}`} />
      <MoneyField label="Interest (optional)" value={values.interest} onChange={set("interest")} currency={c} error={errors.interest} placeholder="0" />
      <Text style={text.caption}>What you repay moves to {item.name}&apos;s balance; interest is an expense.</Text>
      <Total label="Total" minor={total} currency={c} />
      {account && before !== null && total !== null ? (
        <>
          <BalanceCard title="Paid from" account={account.name} beforeMinor={before} afterMinor={before - total} currency={c} />
          <BalanceCard title="Still owed" account={item.name} beforeMinor={owedBefore} afterMinor={Math.max(0, owedBefore - minor[0]!)} currency={c} />
        </>
      ) : null}
      {warning ? <Shortfall warning={warning} /> : null}
      <Submit busy={busy} warning={warning} label={payment ? "Save repayment" : "Paid"} onPay={submit} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// A statutory due: the amount paid (part payments are fine) and interest or a penalty
// ---------------------------------------------------------------------------

export function StatutoryPayForm({ view, item, payment }: { view: LoansView; item: StatutoryItem; payment?: StatutoryPaymentLine }) {
  const [requestKey] = useState(newRequestKey);
  const c = item.due.currency;
  const accounts = view.accounts.filter((a) => a.currency === c);
  const usable = (id: string | null) => (id && accounts.some((a) => a.id === id) ? id : null);
  const wanted = item.item.plannedAccountId ?? item.item.payFromAccountId;
  const gone = !payment && wanted !== null && !usable(wanted);
  const interestAllowed = STATUTORY_TYPES_WITH_INTEREST.includes(item.due.dueType as StatutoryType);
  const [values, setValues] = useState({
    accountId: payment?.accountId ?? (gone ? "" : (usable(wanted) ?? accounts[0]?.id ?? "")),
    paidOn: payment?.paidOn ?? view.today,
    principal: amountInput(payment ? payment.principalMinor : item.leftMinor, c),
    interest: amountInput(payment?.interestMinor ?? 0, c),
  });
  const { pay, busy, fieldErrors: errors, formError, serverShort, clearShort } = usePay();
  const set = (name: keyof typeof values) => (value: string) => {
    clearShort();
    setValues((v) => ({ ...v, [name]: value }));
  };
  if (accounts.length === 0) return <FormMessage tone="info" message={NO_ACCOUNTS} />;

  const parts = [values.principal, interestAllowed ? values.interest : ""].map((v) => parseAmount(v || "0", c, { allowZero: true }));
  const minor = parts.map((p) => (p.ok ? p.minor : 0));
  const total = parts.every((p) => p.ok) ? addMinor(...minor) : null;
  const account = accounts.find((a) => a.id === values.accountId);
  const before = account ? addMinor(account.balanceMinor, payment && payment.accountId === account.id ? addMinor(payment.principalMinor, payment.interestMinor) : 0) : null;
  const short = total !== null && before !== null ? shortfallMinor(before, total) : 0;
  const warning = serverShort ?? (short > 0 && account ? shortfallMessage(short, account.name, c, "this due") : null);
  const left = addMinor(item.leftMinor, payment?.principalMinor ?? 0);

  function submit(allowShortfall: boolean) {
    const input = {
      accountId: values.accountId,
      paidOn: values.paidOn,
      principal: values.principal,
      interest: interestAllowed ? values.interest : "",
      fees: "",
      allowShortfall: allowShortfall ? "true" : "",
      idempotencyKey: requestKey,
    };
    void pay(() => (payment ? editDuePayment(getSupabase(), { ...input, paymentId: payment.id }) : payDueItem(getSupabase(), { ...input, dueItemId: item.item.id })));
  }

  return (
    <View testID="statutory-pay-form" style={styles.gap}>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      {gone ? <FormMessage tone="info" message={`${item.item.payFromAccountName ? `${item.item.payFromAccountName} is archived.` : "The planned account is gone."} Choose the account you paid from.`} /> : null}
      <SelectField
        label="Paid from"
        value={values.accountId}
        options={accountOptions(accounts)}
        onChange={set("accountId")}
        hint="Bank, cash and other accounts, with balances"
        error={serverShort ? undefined : errors.accountId}
        searchPlaceholder="Search accounts"
      />
      <DateField label="Paid on" value={values.paidOn} max={view.today} onChange={set("paidOn")} error={errors.paidOn} />
      <MoneyField label="Amount paid" value={values.principal} onChange={set("principal")} currency={c} error={errors.principal} hint={`${money(left, c)} still due; part payments are fine`} />
      {interestAllowed ? (
        <MoneyField label="Interest or penalty (optional)" value={values.interest} onChange={set("interest")} currency={c} error={errors.interest} placeholder="0" hint="Not part of the amount due" />
      ) : null}
      <Text style={text.caption}>{item.due.dueType === "fine" ? "Posted as an expense in Fines & penalties." : "Posted as an expense in Taxes; interest or a penalty in Fines & penalties."}</Text>
      <Total label="Total" minor={total} currency={c} />
      {account && before !== null && total !== null ? (
        <>
          <BalanceCard title="Paid from" account={account.name} beforeMinor={before} afterMinor={before - total} currency={c} />
          <BalanceCard title="Still due" account={item.name} beforeMinor={left} afterMinor={Math.max(0, left - minor[0]!)} currency={c} />
        </>
      ) : null}
      {warning ? <Shortfall warning={warning} /> : null}
      <Submit busy={busy} warning={warning} label={payment ? "Save payment" : "Paid"} onPay={submit} />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Will pay later (card bill, borrowing instalment, statutory due) and Void
// ---------------------------------------------------------------------------

export function PlanForm({
  view,
  dueItemId,
  currency,
  plannedOn,
  accountIds,
}: {
  view: LoansView;
  dueItemId: string;
  currency: string;
  plannedOn: string | null;
  /** Account choices in order (the plan's, then the one it is paid from); the first usable is picked. */
  accountIds: (string | null)[];
}) {
  const router = useRouter();
  const accounts = view.accounts.filter((a) => a.currency === currency);
  const first = accountIds.find((id) => id && accounts.some((a) => a.id === id)) ?? accounts[0]?.id ?? "";
  const [values, setValues] = useState({ accountId: first, plannedOn: plannedOn && plannedOn >= view.today ? plannedOn : view.today });
  const { save, busy, fieldErrors: errors, formError } = useSave();
  if (accounts.length === 0) return <FormMessage tone="info" message={NO_ACCOUNTS} />;
  return (
    <View style={styles.gap}>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <SelectField
        label="Will pay from"
        value={values.accountId}
        options={accountOptions(accounts)}
        onChange={(id) => setValues((v) => ({ ...v, accountId: id }))}
        error={errors.accountId}
        searchPlaceholder="Search accounts"
      />
      <DateField label="Pay on" value={values.plannedOn} min={view.today} max={FAR_DATE} onChange={(d) => setValues((v) => ({ ...v, plannedOn: d }))} error={errors.plannedOn} />
      <Text style={text.caption}>Nothing is deducted until you confirm Paid.</Text>
      <Button label={busy ? "Saving…" : "Save plan"} fullWidth loading={busy} onPress={() => void save(() => planDueItem(getSupabase(), { dueItemId, ...values }).catch(failed))} />
      {plannedOn ? (
        <Button label="Remove plan" variant="secondary" fullWidth disabled={busy} onPress={() => void save(() => clearDuePlan(getSupabase(), { dueItemId }).catch(failed))} />
      ) : null}
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

/** Void a payment: what happens in words, an optional reason, one request key per sheet. */
export function VoidPaymentForm({ body, write }: { body: string; write: (key: string, reason: string | undefined) => Promise<WriteResult> }) {
  const router = useRouter();
  const [key] = useState(newRequestKey);
  const [reason, setReason] = useState("");
  const { save, busy, formError } = useSave();
  return (
    <View style={styles.gap}>
      <Text style={text.body}>{body}</Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <TextField label="Reason (optional)" value={reason} onChangeText={setReason} maxLength={200} />
      <Button label={busy ? "Voiding…" : "Void payment"} fullWidth loading={busy} onPress={() => void save(() => write(key, reason.trim() || undefined).catch(failed))} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

/** "Bill ₹12,000, due 5 Dec 2026" style lines for the sheet's intro. */
export const dueLine = (minor: number, currency: string, date: string, today: string) => `${money(minor, currency)} still due ${date < today ? "since" : "on"} ${fullDate(date)}.`;

const styles = StyleSheet.create({
  gap: { gap: spacing[4] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  total: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", padding: spacing[4], borderRadius: radius.control, backgroundColor: colors.canvas },
  totalAmount: { fontFamily: fontFamily.heading, fontSize: fontSize["2xl"], color: colors.ink, fontVariant: ["tabular-nums"] },
  warning: { gap: 4, padding: spacing[3], borderRadius: radius.control, backgroundColor: mobile.categoryTints.peach },
  warningTitle: { ...text.bodySmall, fontFamily: fontFamily.bodySemibold, color: mobile.colors.warning },
});
