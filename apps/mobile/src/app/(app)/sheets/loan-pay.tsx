import { type DueItem, type LoanItem, type LoansView, type PaymentRecord, clearDuePlan, editDuePayment, fullDate, money, newRequestKey, payDueItem, planDueItem, voidDuePayment } from "@fin-creador/api";
import { addMinor, minorToInputString, parseAmount } from "@fin-creador/domain";
import { shortfallMessage } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RotateCw } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Button } from "@/components/button";
import { BalanceCard } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { MoneyField } from "@/components/money-field";
import { Segmented } from "@/components/segmented";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { NETWORK_ERROR } from "@/lib/income-store";
import { findDue, useLoansView } from "@/lib/loans-data";
import { dueAmount, payEffect } from "@/lib/loans-text";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { colors, fontFamily, mobile, radius, spacing, text } from "@/theme";

// The one Pay sheet (Sprint 13c PR 4a): "Paid" or "Will pay later" for an EMI, change a payment, or
// void it. The web's PayForm (apps/web/components/loans/pay-form.tsx): the split defaults from the
// schedule and every part can be changed; the paying account and the loan show before → after;
// an account that can't cover it is a warning with "Pay anyway" (the same request key, so it is
// paid once). The shared writers (payDueItem, planDueItem, clearDuePlan, editDuePayment,
// voidDuePayment) check everything again. A failed save keeps what was typed.

type Action = "pay" | "later" | "edit" | "void";
type Mode = "paid" | "later";
const MODES = [
  { value: "paid", label: "Paid" },
  { value: "later", label: "Will pay later" },
] as const;
const FAR_DATE = "2199-12-31";

const failed = () => ({ status: "error" as const, message: NETWORK_ERROR });

export default function LoanPaySheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string }>();
  const raw = param(params.action);
  const action: Action = raw === "later" || raw === "edit" || raw === "void" ? raw : "pay";
  const { state, refresh } = useLoansView();
  // Read again on open: the EMI may have been paid on another device since the list loaded.
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const view = state.status === "ready" ? state.data : null;
  const found = view ? findDue(view, param(params.id)) : undefined;
  const item = found?.item;
  const title = !item
    ? "Pay EMI"
    : action === "edit"
      ? `Edit payment for ${item.label}`
      : action === "void"
        ? `Void the payment for ${item.label}?`
        : `${item.label}, due ${fullDate(item.dueDate)}`;

  return (
    <Sheet eyebrow={found?.loan.name ?? "Loans & dues"} title={title}>
      {state.status === "loading" ? (
        <View style={styles.center} accessibilityLabel="Loading the EMI" accessibilityState={{ busy: true }}>
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : !view ? (
        <View style={styles.gap}>
          <FormMessage
            tone="error"
            message={state.status === "offline" ? "We couldn't load your loans. Check your connection and try again." : state.status === "error" ? state.message : ""}
          />
          <Button label="Try again" variant="secondary" icon={RotateCw} onPress={() => void refresh()} />
        </View>
      ) : !found || !item ? (
        <FormMessage tone="error" message="We couldn't find that EMI. Go back and pull to refresh." />
      ) : action === "edit" || action === "void" ? (
        item.payment ? (
          action === "void" ? (
            <VoidForm payment={item.payment} currency={found.loan.loan.currency} />
          ) : (
            <PayForm view={view} loan={found.loan} item={item} payment={item.payment} startMode="paid" />
          )
        ) : (
          <FormMessage tone="info" message="This EMI has no payment now. It may have been voided on another device." />
        )
      ) : item.status !== "pending" || item.notNeeded ? (
        <FormMessage tone="info" message={item.status === "paid" ? "This EMI is already paid." : "This EMI has nothing to pay."} />
      ) : found.loan.loan.archivedAt !== null ? (
        <FormMessage tone="info" message="This loan is archived. Restore it to pay its EMIs." />
      ) : (
        <PayForm view={view} loan={found.loan} item={item} startMode={action === "later" ? "later" : "paid"} />
      )}
    </Sheet>
  );
}

function PayForm({ view, loan, item, payment, startMode }: { view: LoansView; loan: LoanItem; item: DueItem; payment?: PaymentRecord; startMode: Mode }) {
  const router = useRouter();
  const currency = loan.loan.currency;
  const accounts = view.accounts.filter((a) => a.currency === currency);
  // One key per opened sheet; "Pay anyway" and a retry after a failure reuse it, so it is paid once.
  const [requestKey] = useState(newRequestKey);
  const [mode, setMode] = useState<Mode>(payment ? "paid" : startMode);
  const split = payment ?? item.split;
  const amount = (minor: number) => (minor > 0 ? minorToInputString(minor, currency) : "");
  const [values, setValues] = useState({
    accountId: payment?.accountId ?? item.plannedAccountId ?? accounts[0]?.id ?? "",
    paidOn: payment?.paidOn ?? view.today,
    plannedOn: item.plannedOn && item.plannedOn >= view.today ? item.plannedOn : view.today,
    principal: split ? amount(split.principalMinor) : "",
    interest: split ? amount(split.interestMinor) : "",
    fees: split ? amount(split.feesMinor) : "",
  });
  const [serverShort, setServerShort] = useState<string | null>(null);
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof typeof values) => (value: string) => {
    setServerShort(null);
    setValues((v) => ({ ...v, [name]: value }));
  };

  if (accounts.length === 0) {
    return <FormMessage tone="info" message="Add a bank, cash or other account on the Income screen first. EMIs are paid from one of them." />;
  }

  // Live total and before → after (the server checks again).
  const parts = [values.principal, values.interest, values.fees].map((v) => parseAmount(v || "0", currency, { allowZero: true }));
  const minor = parts.map((p) => (p.ok ? p.minor : 0));
  const total = parts.every((p) => p.ok) ? addMinor(...minor) : null;
  const account = accounts.find((a) => a.id === values.accountId);
  const effect =
    account && total !== null
      ? payEffect({ balanceMinor: account.balanceMinor, accountId: account.id, item, loan, principalMinor: minor[0]!, totalMinor: total, payment })
      : null;
  const short = mode === "paid" && effect && effect.accountAfterMinor < 0 && account ? shortfallMessage(-effect.accountAfterMinor, account.name, currency) : null;
  const warning = serverShort ?? short;

  async function submit(allowShortfall: boolean) {
    if (mode === "later") {
      await save(() => planDueItem(getSupabase(), { dueItemId: item.id, accountId: values.accountId, plannedOn: values.plannedOn }).catch(failed));
      return;
    }
    const input = {
      dueItemId: item.id,
      accountId: values.accountId,
      paidOn: values.paidOn,
      principal: values.principal,
      interest: values.interest,
      fees: values.fees,
      allowShortfall: allowShortfall ? "true" : "",
      idempotencyKey: requestKey,
    };
    const r = await save(() => (payment ? editDuePayment(getSupabase(), { ...input, paymentId: payment.id }) : payDueItem(getSupabase(), input)).catch(failed));
    // The account can't cover it: said once, in the warning with "Pay anyway".
    if (r.status === "error" && (r as { shortfallMinor?: number }).shortfallMinor) setServerShort(r.fieldErrors?.accountId ?? r.message);
  }

  const options = accounts.map((a) => ({ value: a.id, label: `${a.name} · ${money(a.balanceMinor, a.currency)}` }));
  const accountError = serverShort ? undefined : errors.accountId;
  return (
    <View style={styles.gap}>
      <Text style={text.bodySmall}>
        Amount due {money(dueAmount(item), currency)}
        {item.plannedOn && mode === "paid" && !payment ? ` · planned for ${fullDate(item.plannedOn)}` : ""}
      </Text>
      {formError && !serverShort ? <FormMessage tone="error" message={formError} /> : null}
      {payment ? null : <Segmented label="Status" options={MODES} value={mode} onChange={setMode} />}
      <SelectField
        label={mode === "paid" ? "Paid from" : "Will pay from"}
        value={values.accountId}
        options={options}
        onChange={set("accountId")}
        hint="Bank, cash and other accounts, with balances"
        error={accountError}
        searchPlaceholder="Search accounts"
      />
      {mode === "paid" ? (
        <>
          <DateField label="Paid on" value={values.paidOn} max={view.today} onChange={set("paidOn")} error={errors.paidOn} />
          <MoneyField label="Principal" value={values.principal} onChange={set("principal")} currency={currency} error={errors.principal} />
          <MoneyField label="Interest" value={values.interest} onChange={set("interest")} currency={currency} error={errors.interest} />
          <MoneyField label="Fees (optional)" value={values.fees} onChange={set("fees")} currency={currency} error={errors.fees} />
          <Text style={text.caption}>Principal moves to the loan; interest and fees are expenses. Change the split to match your statement.</Text>
          <View style={styles.total} accessibilityLiveRegion="polite">
            <Text style={text.label}>Total</Text>
            <Text testID="pay-total" style={styles.totalAmount}>{total === null ? "—" : money(total, currency)}</Text>
          </View>
          {effect && account ? (
            <>
              <BalanceCard title="Paid from" account={account.name} beforeMinor={effect.accountBeforeMinor} afterMinor={effect.accountAfterMinor} currency={currency} />
              <BalanceCard title="Loan owed" account={loan.name} beforeMinor={effect.owedBeforeMinor} afterMinor={effect.owedAfterMinor} currency={currency} />
            </>
          ) : null}
          {warning ? (
            <View accessibilityRole="alert" style={styles.warning}>
              <Text style={styles.warningTitle}>{warning}.</Text>
              <Text style={text.bodySmall}>Choose another account, or pay anyway if you will add money first.</Text>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <DateField label="Pay on" value={values.plannedOn} min={view.today} max={FAR_DATE} onChange={set("plannedOn")} error={errors.plannedOn} />
          <Text style={text.caption}>Nothing is deducted until you confirm Paid.</Text>
        </>
      )}

      {mode === "paid" && warning ? (
        <Button label={busy ? "Saving…" : "Pay anyway"} fullWidth loading={busy} onPress={() => void submit(true)} />
      ) : (
        <Button
          label={busy ? "Saving…" : mode === "later" ? "Save plan" : payment ? "Save payment" : "Mark as paid"}
          fullWidth
          loading={busy}
          onPress={() => void submit(false)}
        />
      )}
      {mode === "later" && item.plannedOn ? (
        <Button
          label="Remove plan"
          variant="secondary"
          fullWidth
          disabled={busy}
          onPress={() => void save(() => clearDuePlan(getSupabase(), { dueItemId: item.id }).catch(failed))}
        />
      ) : null}
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

function VoidForm({ payment, currency }: { payment: PaymentRecord; currency: string }) {
  const router = useRouter();
  const [requestKey] = useState(newRequestKey);
  const [reason, setReason] = useState("");
  const { save, busy, formError } = useSave();
  const paidMinor = addMinor(payment.principalMinor, payment.interestMinor, payment.feesMinor);
  return (
    <View style={styles.gap}>
      <Text style={text.body}>
        {money(paidMinor, currency)} paid {fullDate(payment.paidOn)}. Every entry it posted is voided and the EMI is pending again.
      </Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <TextField label="Reason (optional)" value={reason} onChangeText={setReason} maxLength={200} />
      <Button
        label={busy ? "Voiding…" : "Void payment"}
        fullWidth
        loading={busy}
        onPress={() =>
          void save(() => voidDuePayment(getSupabase(), { paymentId: payment.id, idempotencyKey: requestKey, reason: reason.trim() || undefined }).catch(failed))
        }
      />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: spacing[10], alignItems: "center" },
  gap: { gap: spacing[4] },
  total: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", padding: spacing[4], borderRadius: radius.control, backgroundColor: colors.canvas },
  totalAmount: { fontFamily: fontFamily.heading, fontSize: 24, color: colors.ink, fontVariant: ["tabular-nums"] },
  warning: { gap: 4, padding: spacing[3], borderRadius: radius.control, backgroundColor: mobile.categoryTints.peach },
  warningTitle: { ...text.bodySmall, fontFamily: fontFamily.bodySemibold, color: mobile.colors.warning },
});
