import {
  type LoanItem,
  type LoansView,
  type RevisionPreview,
  type WriteResult,
  addLoan,
  deleteLoan,
  fullDate,
  linkCardEmi,
  money,
  newRequestKey,
  previewLoanRevision,
  reviseLoan,
  setLoanArchived,
} from "@fin-creador/api";
import { type LoanType, addDays, loanSchedule, minorToInputString, scheduleTotals } from "@fin-creador/domain";
import { CARD_EMI_NOTE, LOAN_RATE_KIND_OPTIONS, LOAN_TYPE_OPTIONS, MORATORIUM_INTEREST_OPTIONS, loanFormSchema } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RotateCw } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { Chip } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { MoneyField } from "@/components/money-field";
import { Segmented } from "@/components/segmented";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { NETWORK_ERROR } from "@/lib/income-store";
import { findLoan, useLoansView } from "@/lib/loans-data";
import { bpsToInput } from "@/lib/loans-text";
import { getSupabase } from "@/lib/supabase";
import { explainFailure, useSave } from "@/lib/use-save";
import { colors, fontFamily, fontSize, radius, spacing, text } from "@/theme";

// Loan sheets (Sprint 13c PR 4a): add a loan in two steps (type, then lender and details), edit it
// (the add form pre-filled, checked as on the day the loan was added, saved through revise_loan
// after one review step: owed before → after and the pending EMIs rebuilt), archive, delete an
// archived loan that never had a payment, and link a credit card EMI to a card. The web's LoanForm
// (apps/web/components/loans/loan-form.tsx): the same shared schema and domain maths estimate the
// EMI and schedule while typing; the bank's own EMI overwrites the estimate.

type Action = "add" | "edit" | "archive" | "delete" | "link";
type Values = {
  loanType: string;
  typeOther: string;
  lender: string;
  nickname: string;
  sanctioned: string;
  disbursed: string;
  rate: string;
  rateKind: string;
  tenureMonths: string;
  startMode: string;
  outstanding: string;
  remainingMonths: string;
  nextDueDate: string;
  thisMonthPaid: string;
  firstEmiDate: string;
  moratoriumMonths: string;
  moratoriumInterest: string;
  emi: string;
};

const PREVIEW_KEY = "00000000-0000-4000-8000-000000000000";
const FAR_DATE = "2199-12-31";
const STEP_ONE_FIELDS = new Set(["loanType", "typeOther"]);
const START_OPTIONS = [
  { value: "ongoing", label: "Ongoing" },
  { value: "starts_later", label: "Starts later" },
] as const;
const THIS_MONTH_OPTIONS = [
  { value: "paid", label: "Already paid" },
  { value: "due", label: "Still due" },
] as const;

const failed = () => ({ status: "error" as const, message: NETWORK_ERROR });

/** What is sent and checked: the dates and answers of the other repayment kind are left blank. */
function cleaned(v: Values): Values {
  const ongoing = v.startMode === "ongoing";
  return { ...v, nextDueDate: ongoing ? v.nextDueDate : "", thisMonthPaid: ongoing ? v.thisMonthPaid : "", firstEmiDate: ongoing ? "" : v.firstEmiDate };
}

function emptyValues(today: string): Values {
  return {
    loanType: "", typeOther: "", lender: "", nickname: "", sanctioned: "", disbursed: "", rate: "", rateKind: "fixed", tenureMonths: "",
    startMode: "ongoing", outstanding: "", remainingMonths: "", nextDueDate: today, thisMonthPaid: "due", firstEmiDate: addDays(today, 1),
    moratoriumMonths: "", moratoriumInterest: "", emi: "",
  };
}

/** The add form's answers for a loan as it was added (the web's valuesFrom). */
function valuesFrom(item: LoanItem): Values {
  const l = item.loan;
  const amount = (minor: number) => minorToInputString(minor, l.currency);
  const paidBefore = item.items.some((d) => d.kind === "loan_emi" && d.seq === 0);
  const ongoing = l.startMode === "ongoing";
  return {
    loanType: l.loanType,
    typeOther: l.typeOther ?? "",
    lender: l.lender,
    nickname: l.nickname ?? "",
    sanctioned: amount(l.sanctionedMinor),
    disbursed: amount(l.disbursedMinor),
    rate: bpsToInput(l.rateBps),
    rateKind: l.rateKind,
    tenureMonths: String(l.tenureMonths),
    startMode: l.startMode,
    outstanding: ongoing ? amount(l.openingOutstandingMinor) : "",
    remainingMonths: ongoing ? String(l.instalmentMonths) : "",
    nextDueDate: ongoing ? l.firstDueDate : l.trackingStartedOn,
    thisMonthPaid: ongoing ? (paidBefore ? "paid" : "due") : "",
    firstEmiDate: ongoing ? l.trackingStartedOn : l.firstDueDate,
    moratoriumMonths: l.moratoriumMonths > 0 ? String(l.moratoriumMonths) : "",
    moratoriumInterest: l.moratoriumInterest ?? "",
    emi: amount(l.emiMinor),
  };
}

export default function LoanSheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string }>();
  const raw = param(params.action);
  const action: Action = raw === "edit" || raw === "archive" || raw === "delete" || raw === "link" ? raw : "add";
  const { state, refresh } = useLoansView();
  // Read again on open: the loan may have changed on another device since the list loaded.
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const view = state.status === "ready" ? state.data : null;
  const item = view ? findLoan(view, param(params.id)) : undefined;
  const name = item?.name ?? "loan";
  const title =
    action === "add" ? "Add loan" : action === "edit" ? `Edit ${name}` : action === "archive" ? `Archive ${name}?` : action === "delete" ? `Delete ${name} permanently?` : "Link to card";

  return (
    <Sheet eyebrow={action === "link" ? name : "Loans & liabilities"} title={title}>
      {state.status === "loading" ? (
        <View style={styles.center} accessibilityLabel="Loading loans" accessibilityState={{ busy: true }}>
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
      ) : action === "add" ? (
        <LoanForm today={view.today} currency={view.currency} />
      ) : !item ? (
        <FormMessage tone="error" message="We couldn't find that loan. Go back and pull to refresh." />
      ) : action === "edit" ? (
        <LoanForm today={item.loan.trackingStartedOn} currency={item.loan.currency} item={item} />
      ) : action === "link" ? (
        <LinkForm item={item} view={view} />
      ) : (
        <Confirm item={item} archive={action === "archive"} />
      )}
    </Sheet>
  );
}

// ---- Add or edit ------------------------------------------------------------------------

function LoanForm({ today, currency, item }: { today: string; currency: string; item?: LoanItem }) {
  const router = useRouter();
  // One key per opened sheet; a retry after a failure reuses it, so the loan is added (or corrected) once.
  const [requestKey] = useState(newRequestKey);
  const [step, setStep] = useState<1 | 2>(item ? 2 : 1);
  const [values, setValues] = useState<Values>(() => (item ? valuesFrom(item) : emptyValues(today)));
  // Until the person types an EMI, the field shows the estimate and the server calculates it.
  const [emiTouched, setEmiTouched] = useState(item ? item.loan.emiMinor !== item.loan.emiEstimateMinor : false);
  const [stepError, setStepError] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<RevisionPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<{ message: string; fieldErrors: Record<string, string> } | null>(null);
  const { save, busy, fieldErrors, formError } = useSave();
  // With payments recorded, the repayment start, EMI dates and moratorium stay (the database refuses them too).
  const locked = item ? item.hasPayments || item.items.some((d) => d.status === "paid") : false;
  const errors = { ...fieldErrors, ...(checkResult?.fieldErrors ?? {}), ...stepError };
  const put = (name: keyof Values) => (value: string) => {
    setConfirm(null);
    setValues((v) => ({ ...v, [name]: value }));
  };
  const schema = useMemo(() => loanFormSchema({ today, currency }), [today, currency]);
  const card = values.loanType === "credit_card_emi";

  const estimate = useMemo(() => {
    const parsed = schema.safeParse({ ...cleaned(values), emi: "", idempotencyKey: PREVIEW_KEY });
    return parsed.success ? parsed.data : null;
  }, [schema, values]);

  const preview = useMemo(() => {
    const parsed = emiTouched ? schema.safeParse({ ...cleaned(values), idempotencyKey: PREVIEW_KEY }) : null;
    const l = parsed ? (parsed.success ? parsed.data : null) : estimate;
    if (!l) return null;
    const principalMinor = l.startMode === "ongoing" ? l.outstandingMinor : l.disbursedMinor + l.capitalisedMinor;
    try {
      const rows = loanSchedule({ principalMinor, rateBps: l.rateBps, emiMinor: l.emiMinor, months: l.remainingMonths, firstDueDate: l.firstDueDate });
      return { emiMinor: l.emiMinor, ...scheduleTotals(rows) };
    } catch {
      return null;
    }
  }, [schema, values, emiTouched, estimate]);

  function nextStep() {
    if (!values.loanType) return setStepError({ loanType: "Choose a loan type" });
    if (values.loanType === "other" && !values.typeOther.trim()) return setStepError({ typeOther: "Say what kind of loan it is" });
    setStepError({});
    setStep(2);
  }

  const input = () => ({ ...cleaned(values), emi: emiTouched ? values.emi : "", idempotencyKey: requestKey });

  async function submit() {
    if (step === 1) return nextStep();
    setCheckResult(null);
    if (item && !confirm) {
      // The review writes nothing: owed before → after and the pending EMIs rebuilt.
      setChecking(true);
      try {
        const r = await previewLoanRevision(getSupabase(), { ...input(), loanId: item.loan.id }).catch((): WriteResult => failed());
        if (r.status === "success" && "preview" in r) setConfirm(r.preview);
        else if (r.status === "error") {
          const explained = await explainFailure(r);
          setCheckResult({ message: explained.status === "error" ? explained.message : r.message, fieldErrors: r.fieldErrors ?? {} });
        }
      } finally {
        setChecking(false);
      }
      return;
    }
    const r = await save(() => (item ? reviseLoan(getSupabase(), { ...input(), loanId: item.loan.id }) : addLoan(getSupabase(), input())).catch(failed));
    setConfirm(null);
    if (r.status === "error" && Object.keys(r.fieldErrors ?? {}).some((f) => STEP_ONE_FIELDS.has(f))) setStep(1);
  }

  const field = (name: keyof Values, label: string, props: Partial<React.ComponentProps<typeof TextField>> = {}) => (
    <TextField label={label} value={values[name]} onChangeText={put(name)} error={errors[name]} autoCorrect={false} {...props} />
  );
  const amountField = (name: keyof Values, label: string, hint?: string) => (
    <MoneyField label={label} value={values[name]} onChange={put(name)} currency={currency} error={errors[name]} hint={hint} />
  );
  const message = checkResult?.message ?? formError;
  const typeLabel = LOAN_TYPE_OPTIONS.find((o) => o.value === values.loanType)?.label;

  if (step === 1) {
    return (
      <View testID="loan-form" style={styles.gap}>
        <Text style={text.label}>Loan type</Text>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Loan type">
          {LOAN_TYPE_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} selected={values.loanType === o.value} onPress={() => put("loanType")(o.value as LoanType)} />
          ))}
        </View>
        {errors.loanType ? <FormMessage tone="error" message={errors.loanType} /> : null}
        {values.loanType === "other" ? field("typeOther", "What kind of loan?", { placeholder: "e.g. Family loan", maxLength: 40 }) : null}
        <Button label="Next" fullWidth onPress={() => void submit()} />
        <Button label="Cancel" variant="secondary" fullWidth onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <View testID="loan-form" style={styles.gap}>
      {message ? <FormMessage tone="error" message={message} /> : null}
      {item ? (
        <FormMessage
          tone="info"
          message={
            locked
              ? `Correct any figure as it was on ${fullDate(today)}, the day you added this loan. Payments are recorded, so the repayment start, EMI dates and moratorium stay as they are; payments already recorded don't change.`
              : `Correct any figure as it was on ${fullDate(today)}, the day you added this loan.`
          }
        />
      ) : (
        <Text style={text.bodySmall}>Use the figures on your loan statement or sanction letter.</Text>
      )}
      <View style={styles.typeRow}>
        <Text style={[text.bodySmall, styles.flex]}>
          <Text style={styles.strong}>{typeLabel}</Text>
          {values.loanType === "other" && values.typeOther ? ` · ${values.typeOther}` : ""}
        </Text>
        <Button label="Change" variant="ghost" onPress={() => setStep(1)} />
      </View>
      {field("lender", card ? "Card issuer" : "Lender", { placeholder: card ? "e.g. SBI Card" : "e.g. State Bank of India", maxLength: 80, hint: "Your bank or lender's name" })}
      {field("nickname", "Nickname (optional)", { placeholder: card ? "e.g. Phone EMI" : "e.g. Car loan", maxLength: 40, hint: "No card or account numbers" })}
      {amountField("sanctioned", "Sanctioned amount")}
      {amountField("disbursed", "Amount taken", values.startMode === "ongoing" ? "If interest was added to the loan, enter what you owe now" : "Not more than the sanctioned amount")}
      {field("rate", "Interest rate (% a year)", { keyboardType: "decimal-pad", placeholder: "e.g. 8.5", hint: card ? "0 for a no-cost EMI" : "Up to 2 decimals" })}
      <Segmented label="Rate" options={LOAN_RATE_KIND_OPTIONS} value={values.rateKind === "floating" ? "floating" : "fixed"} onChange={put("rateKind")} />
      {field("tenureMonths", "Tenure (months)", { keyboardType: "number-pad", placeholder: "e.g. 60", maxLength: 3 })}
      <Segmented label="Repayment" options={START_OPTIONS} value={values.startMode === "starts_later" ? "starts_later" : "ongoing"} onChange={put("startMode")} disabled={locked} />
      {errors.startMode ? <FormMessage tone="error" message={errors.startMode} /> : null}
      {values.startMode === "ongoing" ? (
        <>
          {amountField("outstanding", item ? "Owed on the day you added this loan" : "Owed today", item ? `Principal outstanding on ${fullDate(today)}` : "Principal outstanding from your statement")}
          {field("remainingMonths", "EMIs left", {
            keyboardType: "number-pad",
            placeholder: "e.g. 48",
            maxLength: 3,
            hint: values.thisMonthPaid === "paid" ? "Not counting this month's" : "Counting this month's",
          })}
          <Segmented label="This month's EMI" options={THIS_MONTH_OPTIONS} value={values.thisMonthPaid === "paid" ? "paid" : "due"} onChange={put("thisMonthPaid")} disabled={locked} />
          {locked ? (
            <Text style={text.caption}>
              {values.thisMonthPaid === "paid" ? "Next EMI date" : "This month's EMI date"}: {fullDate(values.nextDueDate)}
            </Text>
          ) : (
            <DateField
              label={values.thisMonthPaid === "paid" ? "Next EMI date" : "This month's EMI date"}
              value={values.nextDueDate}
              max={FAR_DATE}
              onChange={put("nextDueDate")}
              error={errors.nextDueDate}
            />
          )}
        </>
      ) : (
        <>
          {locked ? (
            <Text style={text.caption}>First EMI date: {fullDate(values.firstEmiDate)}</Text>
          ) : (
            <DateField label="First EMI date" value={values.firstEmiDate} min={addDays(today, 1)} max={FAR_DATE} onChange={put("firstEmiDate")} error={errors.firstEmiDate} />
          )}
          {field("moratoriumMonths", "Moratorium (months)", {
            keyboardType: "number-pad",
            placeholder: "0",
            maxLength: 3,
            hint: "Months before EMIs start with no EMI",
            editable: !locked,
          })}
          {Number(values.moratoriumMonths) > 0 ? (
            <>
              <Text style={text.label}>Interest during the moratorium</Text>
              <View style={styles.chips}>
                {MORATORIUM_INTEREST_OPTIONS.map((o) => (
                  <Chip key={o.value} label={o.label} selected={values.moratoriumInterest === o.value} disabled={locked} onPress={() => put("moratoriumInterest")(o.value)} />
                ))}
              </View>
              {errors.moratoriumInterest ? <FormMessage tone="error" message={errors.moratoriumInterest} /> : null}
              {values.moratoriumInterest === "capitalise" && estimate ? (
                <Text style={text.caption}>Interest added when EMIs start (estimate {money(estimate.capitalisedMinor, currency)})</Text>
              ) : values.moratoriumInterest === "pay_monthly" && estimate ? (
                <Text style={text.caption}>About {money(estimate.moratoriumMonthlyInterestMinor, currency)} a month until EMIs start</Text>
              ) : null}
            </>
          ) : null}
        </>
      )}
      <MoneyField
        label="EMI"
        value={emiTouched ? values.emi : estimate ? minorToInputString(estimate.emiMinor, currency) : ""}
        onChange={(v) => {
          setEmiTouched(true);
          put("emi")(v);
        }}
        currency={currency}
        error={errors.emi}
        placeholder="Fill in the details to estimate"
        hint={
          estimate
            ? emiTouched
              ? `Our estimate is ${money(estimate.emiMinor, currency)}. Your bank's EMI is used for the schedule.`
              : "An estimate. Change it to your bank's EMI if it differs."
            : "Calculated from the amount, rate and months. You can change it."
        }
      />
      {emiTouched && estimate ? (
        <View style={styles.start}>
          <Button
            label="Use estimate"
            variant="ghost"
            onPress={() => {
              setConfirm(null);
              setEmiTouched(false);
            }}
          />
        </View>
      ) : null}
      {card ? <Text style={text.caption}>A processing fee and GST go in the fees of the first payment.</Text> : null}

      <View style={styles.preview} accessibilityLiveRegion="polite">
        {confirm ? (
          <>
            <Text style={text.label}>Check before saving</Text>
            <Text style={styles.previewLine}>
              Owed now {money(confirm.owedBeforeMinor, currency)} → {money(confirm.owedAfterMinor, currency)}
            </Text>
            <Text style={text.caption}>
              {confirm.rebuilt === 0 ? "No pending EMIs change" : `${confirm.rebuilt} pending ${confirm.rebuilt === 1 ? "EMI" : "EMIs"} will be rebuilt`}
              {confirm.hasHistory ? ". Payments already recorded don't change." : "."}
            </Text>
          </>
        ) : preview ? (
          <>
            <Text style={text.label}>EMI</Text>
            <Text style={styles.previewLine}>
              {money(preview.emiMinor, currency)} × {preview.instalments}
            </Text>
            <Text style={text.caption}>
              Interest {money(preview.totalInterestMinor, currency)}
              {preview.lastDueDate ? ` · last EMI ${fullDate(preview.lastDueDate)}` : ""}
            </Text>
          </>
        ) : (
          <Text style={text.caption}>Fill in the details to see the EMI and schedule.</Text>
        )}
      </View>

      <Button
        label={item ? (confirm ? (busy ? "Saving…" : "Save changes") : checking ? "Checking…" : "Review changes") : busy ? "Adding…" : "Add loan"}
        fullWidth
        loading={busy || checking}
        onPress={() => void submit()}
      />
      {confirm ? (
        <Button label="Back" variant="secondary" fullWidth disabled={busy} onPress={() => setConfirm(null)} />
      ) : (
        <Button label="Cancel" variant="secondary" fullWidth disabled={busy || checking} onPress={() => router.back()} />
      )}
    </View>
  );
}

// ---- Link to card, archive, delete ------------------------------------------------------

function LinkForm({ item, view }: { item: LoanItem; view: LoansView }) {
  const router = useRouter();
  const [cardId, setCardId] = useState(item.loan.cardId ?? "");
  const { save, busy, formError } = useSave();
  const cards = (view.shortTerm?.cards ?? []).filter((c) => c.card.currency === item.loan.currency && c.card.archivedAt === null);
  return (
    <View style={styles.gap}>
      <Text style={text.bodySmall}>Its EMIs then fill &ldquo;Card EMIs included&rdquo; when you enter that card&apos;s statement.</Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <SelectField
        label="Card"
        value={cardId}
        options={[{ value: "", label: "Not linked" }, ...cards.map((c) => ({ value: c.card.id, label: c.name }))]}
        onChange={setCardId}
        hint={CARD_EMI_NOTE}
        searchPlaceholder="Search cards"
      />
      {cards.length === 0 ? <Text style={text.caption}>No cards yet. Add a card on the web first.</Text> : null}
      <Button
        label={busy ? "Saving…" : "Save"}
        fullWidth
        loading={busy}
        onPress={() => void save(() => linkCardEmi(getSupabase(), { loanId: item.loan.id, cardId: cardId || null }).catch(failed))}
      />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

function Confirm({ item, archive }: { item: LoanItem; archive: boolean }) {
  const router = useRouter();
  const { save, busy, formError } = useSave();
  const run = () =>
    void save(() =>
      (archive ? setLoanArchived(getSupabase(), { loanId: item.loan.id, archived: true }) : deleteLoan(getSupabase(), { loanId: item.loan.id })).catch(failed),
    );
  return (
    <View style={styles.gap}>
      <Text style={text.body}>
        {archive
          ? "It moves to Archived: no reminders and no payments until you restore it. Its history stays."
          : "The loan and its schedule are removed for good. This can't be undone."}
      </Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <Button label={archive ? (busy ? "Archiving…" : "Archive") : busy ? "Deleting…" : "Delete permanently"} fullWidth loading={busy} onPress={run} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: spacing[10], alignItems: "center" },
  gap: { gap: spacing[4] },
  flex: { flex: 1 },
  start: { alignSelf: "flex-start" },
  strong: { fontFamily: fontFamily.bodySemibold, color: colors.ink },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  typeRow: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
  preview: { gap: 4, padding: spacing[4], borderRadius: radius.control, backgroundColor: colors.canvas },
  previewLine: { fontFamily: fontFamily.heading, fontSize: fontSize.xl, color: colors.ink, fontVariant: ["tabular-nums"] },
});
