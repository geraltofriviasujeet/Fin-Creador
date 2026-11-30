import {
  type BorrowingItem,
  type LoansView,
  addBorrowing,
  deleteBorrowing,
  editBorrowing,
  fullDate,
  money,
  newRequestKey,
  setBorrowingArchived,
  setBorrowingReturnPlan,
} from "@fin-creador/api";
import { type BorrowingReturnPlan, borrowingSchedule, minorToInputString, parseAmount } from "@fin-creador/domain";
import { BORROWING_RECEIVED_OPTIONS, BORROWING_RELATIONSHIP_OPTIONS, BORROWING_RETURN_PLAN_OPTIONS, type PayingAccount } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { Choice, Confirm, FAR_DATE, NO_ACCOUNTS, SheetLoading, SwitchRow, failed, sheetStyles } from "@/components/loans/sheet-parts";
import { MoneyField } from "@/components/money-field";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { type BorrowingAction, findBorrowing, useLoansView } from "@/lib/loans-data";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { fontFamily, mobile, radius, spacing, text } from "@/theme";

// Money borrowed on the phone (13c PR 5): add, who it is from and what for, the return plan
// (how much, one-time or instalments, from which account), archive and delete. The web's
// BorrowingForm, BorrowingDetailsForm, ReturnPlanForm and confirms (apps/web/components/cards),
// same fields and wording; repaying is the shared Pay sheet. Nothing is deducted until Paid.

const ACTIONS: readonly BorrowingAction[] = ["add", "details", "returnPlan", "archive", "delete"];
const EYEBROW = "Money borrowed";
const NOTHING_DEDUCTED = "Nothing is deducted until you confirm Paid.";

export default function BorrowingSheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string }>();
  const raw = param(params.action) as BorrowingAction | undefined;
  const action: BorrowingAction = raw && ACTIONS.includes(raw) ? raw : "add";
  const { state, refresh } = useLoansView();
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const view = state.status === "ready" ? state.data : null;
  const item = view ? findBorrowing(view, param(params.id)) : undefined;
  const b = item?.borrowing;
  const title = !item
    ? "Add borrowing"
    : action === "details"
      ? b?.relationship
        ? "Edit details"
        : "Add details"
      : action === "returnPlan"
        ? b?.returnOn
          ? "Edit return plan"
          : "Add return date"
        : action === "archive"
          ? `Archive ${item.name}?`
          : action === "delete"
            ? `Delete ${item.name}?`
            : "Add borrowing";
  return (
    <Sheet eyebrow={item && (action === "details" || action === "returnPlan") ? item.name : EYEBROW} title={title}>
      {!view ? (
        <SheetLoading state={state} refresh={refresh} what="your borrowing" />
      ) : action === "add" ? (
        <BorrowingForm view={view} />
      ) : !item ? (
        <FormMessage tone="error" message="We couldn't find that borrowing. Go back and pull to refresh." />
      ) : (
        <BorrowingAct action={action} view={view} item={item} />
      )}
    </Sheet>
  );
}

function BorrowingAct({ action, view, item }: { action: Exclude<BorrowingAction, "add">; view: LoansView; item: BorrowingItem }) {
  const b = item.borrowing;
  switch (action) {
    case "details":
      return <DetailsForm item={item} />;
    case "returnPlan":
      return <ReturnPlanForm view={view} item={item} />;
    case "archive":
      return item.owedMinor !== 0 ? (
        <FormMessage tone="info" message="Archive once repaid." />
      ) : (
        <Confirm
          body="It moves to Archived. Its history stays."
          label="Archive"
          pending="Archiving…"
          write={() => setBorrowingArchived(getSupabase(), { borrowingId: b.id, archived: true, currency: b.currency })}
        />
      );
    case "delete": {
      if (item.hasRepayments) return <FormMessage tone="info" message="This borrowing has repayments, so it can't be deleted. Archive it once repaid." />;
      const receipt = item.receiptAccountName ? ` It also removes the money-received entry and lowers ${item.receiptAccountName} by ${money(b.borrowedMinor, b.currency)}.` : "";
      return (
        <Confirm
          body={`The borrowing is removed for good.${receipt} This can't be undone.`}
          label="Delete borrowing"
          pending="Deleting…"
          write={() => deleteBorrowing(getSupabase(), { borrowingId: b.id })}
        />
      );
    }
  }
}

const accountOptions = (accounts: readonly PayingAccount[]) => accounts.map((a) => ({ value: a.id, label: `${a.name} · ${money(a.balanceMinor, a.currency)}` }));

/** Who it is from, who they are to you and what it was for. */
function DetailsFields({ values, set, errors }: { values: { lender: string; relationship: string; reason: string }; set: (name: "lender" | "relationship" | "reason") => (v: string) => void; errors: Record<string, string> }) {
  return (
    <>
      <TextField label="Borrowed from" value={values.lender} onChangeText={set("lender")} placeholder="e.g. Ravi" maxLength={80} hint="A name only, no digits" error={errors.lender} autoComplete="off" />
      <Choice label="Who they are to you" options={BORROWING_RELATIONSHIP_OPTIONS} value={values.relationship} onChange={set("relationship")} error={errors.relationship} />
      <TextField label="Borrowed for (optional)" value={values.reason} onChangeText={set("reason")} placeholder="e.g. Bike repair" maxLength={80} hint="A few words; no account or card numbers" error={errors.reason} autoComplete="off" />
    </>
  );
}

type PlanValues = { sameAsBorrowed: boolean; amountToReturn: string; returnOn: string; returnPlan: string; instalments: string; payFromAccountId: string };

const planInput = (v: PlanValues) => ({
  sameAsBorrowed: v.sameAsBorrowed ? "true" : "",
  amountToReturn: v.sameAsBorrowed ? "" : v.amountToReturn,
  returnOn: v.returnOn,
  returnPlan: v.returnOn ? v.returnPlan : "",
  instalments: v.returnOn && v.returnPlan === "instalments" ? v.instalments : "",
  payFromAccountId: v.returnOn ? v.payFromAccountId : "",
});

/**
 * How much to return ("Same as borrowed", or more: the extra is interest) and, with a return
 * date, how (one-time or monthly instalments) and from which account, with the schedule it makes.
 */
function ReturnPlanFields({
  values,
  setValues,
  errors,
  borrowedMinor,
  currency,
  accounts,
  minDate,
}: {
  values: PlanValues;
  setValues: Dispatch<SetStateAction<PlanValues>>;
  errors: Record<string, string>;
  borrowedMinor: number | null;
  currency: string;
  accounts: readonly PayingAccount[];
  minDate: string;
}) {
  const put = <K extends keyof PlanValues>(name: K) => (value: PlanValues[K]) => setValues((v) => ({ ...v, [name]: value }));
  const total = values.sameAsBorrowed
    ? borrowedMinor
    : (() => {
        const a = parseAmount(values.amountToReturn, currency);
        return a.ok ? a.minor : null;
      })();
  const extra = total !== null && borrowedMinor !== null && total > borrowedMinor ? total - borrowedMinor : 0;
  const instalments = values.returnPlan === "instalments";
  let schedule: ReturnType<typeof borrowingSchedule> = [];
  if (values.returnOn && total !== null && borrowedMinor !== null && (values.returnPlan === "once" || instalments)) {
    try {
      schedule = borrowingSchedule({ totalMinor: total, borrowedMinor, returnOn: values.returnOn, returnPlan: values.returnPlan as BorrowingReturnPlan, instalmentCount: instalments ? Number(values.instalments) : null });
    } catch {
      schedule = [];
    }
  }
  return (
    <>
      <SwitchRow label="Return the same as borrowed" hint="Turn off if you agreed to return more (interest or a charge)" value={values.sameAsBorrowed} onChange={put("sameAsBorrowed")} />
      {values.sameAsBorrowed ? null : (
        <MoneyField
          label="How much to return"
          value={values.amountToReturn}
          onChange={put("amountToReturn")}
          currency={currency}
          hint={extra > 0 ? `Interest or charges ${money(extra, currency)}, posted as an expense when you repay` : "At least the amount borrowed"}
          error={errors.amountToReturn}
        />
      )}
      <SwitchRow label="Return by a date" hint="Reminders follow it" value={values.returnOn !== ""} onChange={(on) => put("returnOn")(on ? minDate : "")} />
      {values.returnOn ? (
        <>
          <DateField label={instalments ? "First instalment on" : "Return date"} value={values.returnOn} min={minDate} max={FAR_DATE} onChange={put("returnOn")} error={errors.returnOn} />
          <Choice label="How will you return it?" options={BORROWING_RETURN_PLAN_OPTIONS} value={values.returnPlan} onChange={put("returnPlan")} error={errors.returnPlan} />
          {instalments ? (
            <TextField
              label="Number of instalments"
              value={values.instalments}
              onChangeText={put("instalments")}
              keyboardType="number-pad"
              maxLength={2}
              placeholder="2 to 60"
              hint="Monthly, from the first instalment date"
              error={errors.instalments}
            />
          ) : null}
          <SelectField
            label="Return from"
            value={values.payFromAccountId}
            options={accountOptions(accounts)}
            onChange={put("payFromAccountId")}
            hint="Bank, cash or other account"
            error={errors.payFromAccountId}
            searchPlaceholder="Search accounts"
          />
          {schedule.length > 0 ? (
            <View style={styles.schedule}>
              <Text style={styles.scheduleTitle}>{instalments ? `${schedule.length} instalments` : "One-time settlement"}</Text>
              <View accessibilityLabel="Return schedule" style={styles.list}>
                {schedule.map((i, n) => (
                  <View key={i.seq} style={[styles.line, n > 0 && styles.divider]}>
                    <Text style={[text.bodySmall, styles.num]}>{fullDate(i.dueDate)}</Text>
                    <Text style={[text.bodySmall, styles.num, styles.strong]}>
                      {money(i.amountMinor, currency)}
                      {i.interestMinor > 0 ? ` · interest ${money(i.interestMinor, currency)}` : ""}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          <Text style={text.caption}>{NOTHING_DEDUCTED}</Text>
        </>
      ) : null}
    </>
  );
}

function BorrowingForm({ view }: { view: LoansView }) {
  const router = useRouter();
  const [requestKey] = useState(newRequestKey);
  const currency = view.currency;
  const accounts = view.accounts.filter((a) => a.currency === currency);
  const [values, setValues] = useState({
    lender: "",
    relationship: "",
    reason: "",
    amount: "",
    received: accounts.length ? "into_account" : "earlier",
    accountId: accounts[0]?.id ?? "",
    receivedOn: view.today,
  });
  const [plan, setPlan] = useState<PlanValues>({ sameAsBorrowed: true, amountToReturn: "", returnOn: "", returnPlan: "", instalments: "", payFromAccountId: accounts[0]?.id ?? "" });
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof typeof values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));
  const into = values.received === "into_account";
  const amount = parseAmount(values.amount, currency);
  return (
    <View testID="borrowing-form" style={sheetStyles.gap}>
      <Text style={text.bodySmall}>Money borrowed from friends, family or others.</Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <DetailsFields values={values} set={set} errors={errors} />
      <MoneyField label="Amount borrowed" value={values.amount} onChange={set("amount")} currency={currency} error={errors.amount} />
      <Choice label="The money" options={BORROWING_RECEIVED_OPTIONS} value={values.received} onChange={set("received")} error={errors.received} />
      {into ? (
        accounts.length === 0 ? (
          <FormMessage tone="info" message={NO_ACCOUNTS} />
        ) : (
          <>
            <SelectField
              label="Received into"
              value={values.accountId}
              options={accountOptions(accounts)}
              onChange={set("accountId")}
              hint="Bank, Cash in hand or other account"
              error={errors.accountId}
              searchPlaceholder="Search accounts"
            />
            <DateField label="Received on" value={values.receivedOn} max={view.today} onChange={set("receivedOn")} error={errors.receivedOn} />
          </>
        )
      ) : null}
      <ReturnPlanFields
        values={plan}
        setValues={setPlan}
        errors={errors}
        borrowedMinor={amount.ok ? amount.minor : null}
        currency={currency}
        accounts={accounts}
        minDate={into ? values.receivedOn : view.today}
      />
      <Button
        label={busy ? "Saving…" : "Add borrowing"}
        fullWidth
        loading={busy}
        onPress={() =>
          void save(() =>
            addBorrowing(getSupabase(), { ...values, ...planInput(plan), accountId: into ? values.accountId : "", receivedOn: into ? values.receivedOn : "", idempotencyKey: requestKey }).catch(failed),
          )
        }
      />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

function DetailsForm({ item }: { item: BorrowingItem }) {
  const router = useRouter();
  const b = item.borrowing;
  const [values, setValues] = useState({ lender: b.lender, relationship: b.relationship ?? "", reason: b.reason ?? "" });
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof typeof values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));
  return (
    <View style={sheetStyles.gap}>
      <Text style={text.bodySmall}>Names only: no account or card numbers.</Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <DetailsFields values={values} set={set} errors={errors} />
      <Button label={busy ? "Saving…" : "Save details"} fullWidth loading={busy} onPress={() => void save(() => editBorrowing(getSupabase(), { ...values, borrowingId: b.id }).catch(failed))} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

/** How much to return and the return plan; the due items are rebuilt. */
function ReturnPlanForm({ view, item }: { view: LoansView; item: BorrowingItem }) {
  const router = useRouter();
  const b = item.borrowing;
  const accounts = view.accounts.filter((a) => a.currency === b.currency);
  const keptAccount = b.repayFromAccountId && accounts.some((a) => a.id === b.repayFromAccountId) ? b.repayFromAccountId : "";
  const [plan, setPlan] = useState<PlanValues>({
    sameAsBorrowed: b.amountToReturnMinor === b.borrowedMinor,
    amountToReturn: b.amountToReturnMinor === b.borrowedMinor ? "" : minorToInputString(b.amountToReturnMinor, b.currency),
    returnOn: b.returnOn ?? "",
    returnPlan: b.returnPlan ?? "",
    instalments: b.instalmentCount ? String(b.instalmentCount) : "",
    payFromAccountId: keptAccount || (accounts[0]?.id ?? ""),
  });
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const planned = item.dues.filter((d) => d.status === "pending" && d.plannedOn).length;
  // The date already set may stay even when it is past; a new one is today or later.
  const minDate = b.returnOn && b.returnOn < view.today ? b.returnOn : view.today;
  return (
    <View testID="return-plan-form" style={sheetStyles.gap}>
      <Text style={text.bodySmall}>
        Borrowed {money(b.borrowedMinor, b.currency)}; repaid so far {money(item.repaidMinor, b.currency)}. Repayments already made still count, the earliest instalment first. Reminders follow each date: the day before and on the day.
      </Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      {item.dues.length > 0 ? (
        <FormMessage
          tone={planned > 0 ? "error" : "info"}
          message={
            planned > 0
              ? `Saving replaces the schedule: the ${planned === 1 ? "“Will pay later” plan" : `${planned} “Will pay later” plans`} on pending instalments will be dropped.`
              : "Saving replaces the schedule; any “Will pay later” plan on a pending instalment is dropped."
          }
        />
      ) : null}
      {!keptAccount && b.repayFromAccountId ? <FormMessage tone="info" message="The account it was to be returned from is archived or gone. Choose another." /> : null}
      <ReturnPlanFields values={plan} setValues={setPlan} errors={errors} borrowedMinor={b.borrowedMinor} currency={b.currency} accounts={accounts} minDate={minDate} />
      <Button
        label={busy ? "Saving…" : plan.returnOn ? "Save return plan" : b.returnOn ? "Remove return date" : "Save"}
        fullWidth
        loading={busy}
        onPress={() => void save(() => setBorrowingReturnPlan(getSupabase(), { ...planInput(plan), borrowingId: b.id }).catch(failed))}
      />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  schedule: { gap: spacing[1] },
  scheduleTitle: { ...text.caption, fontFamily: fontFamily.bodySemibold },
  list: { borderRadius: radius.control, borderWidth: 1, borderColor: mobile.colors.line, paddingHorizontal: spacing[3] },
  line: { flexDirection: "row", justifyContent: "space-between", gap: spacing[3], paddingVertical: spacing[1] },
  divider: { borderTopWidth: 1, borderTopColor: mobile.colors.line },
  num: { fontVariant: ["tabular-nums"] },
  strong: { fontFamily: fontFamily.bodySemibold },
});
