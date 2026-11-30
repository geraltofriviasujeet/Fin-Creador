import { type LoansView, type StatutoryItem, addStatutoryDue, deleteStatutoryDue, editStatutoryDue, money, newRequestKey, setStatutoryDueArchived } from "@fin-creador/api";
import { minorToInputString } from "@fin-creador/domain";
import { INDIAN_CITIES, INDIAN_STATES, STATUTORY_TYPE_OPTIONS, STATUTORY_VEHICLE_OPTIONS } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { Choice, Confirm, FAR_DATE, PAST_DATE, SheetLoading, failed, sheetStyles } from "@/components/loans/sheet-parts";
import { MoneyField } from "@/components/money-field";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { type StatutoryAction, findStatutory, useLoansView } from "@/lib/loans-data";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { text } from "@/theme";

// Tax and other statutory dues on the phone (13c PR 5): add or edit a due (income tax payable, a
// fine or another statutory due), archive and delete. The web's DueForm and confirms
// (apps/web/components/statutory/statutory.tsx), same fields and wording; paying is the shared
// Pay sheet. Names only: never challan, RTO or vehicle numbers.

const ACTIONS: readonly StatutoryAction[] = ["add", "edit", "archive", "delete"];
const EYEBROW = "Tax & other dues";
const NOT_GIVEN = "";

export default function StatutorySheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string }>();
  const raw = param(params.action) as StatutoryAction | undefined;
  const action: StatutoryAction = raw && ACTIONS.includes(raw) ? raw : "add";
  const { state, refresh } = useLoansView();
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const view = state.status === "ready" ? state.data : null;
  const item = view ? findStatutory(view, param(params.id)) : undefined;
  const title = !item ? "Add due" : action === "edit" ? "Edit due" : action === "archive" ? `Archive ${item.name}?` : action === "delete" ? `Delete ${item.name}?` : "Add due";
  return (
    <Sheet eyebrow={item && action === "edit" ? item.name : EYEBROW} title={title}>
      {!view ? (
        <SheetLoading state={state} refresh={refresh} what="your dues" />
      ) : action === "add" ? (
        <DueForm view={view} />
      ) : !item ? (
        <FormMessage tone="error" message="We couldn't find that due. Go back and pull to refresh." />
      ) : action === "edit" ? (
        <DueForm view={view} item={item} />
      ) : action === "archive" ? (
        item.state !== "paid" ? (
          <FormMessage tone="info" message="Archive once fully paid." />
        ) : (
          <Confirm
            body="It moves to Archived. Its payments stay in your expenses."
            label="Archive"
            pending="Archiving…"
            write={() => setStatutoryDueArchived(getSupabase(), { statutoryDueId: item.due.id, archived: true, currency: item.due.currency })}
          />
        )
      ) : item.hasHistory ? (
        <FormMessage tone="info" message="This due has payments, so it can't be deleted. Archive it once fully paid." />
      ) : (
        <Confirm
          body="It was never paid, so it is removed for good. This can't be undone."
          label="Delete due"
          pending="Deleting…"
          write={() => deleteStatutoryDue(getSupabase(), { statutoryDueId: item.due.id })}
        />
      )}
    </Sheet>
  );
}

const withNotGiven = (options: readonly { value: string; label: string }[]) => [{ value: NOT_GIVEN, label: "Not given" }, ...options];

function DueForm({ view, item }: { view: LoansView; item?: StatutoryItem }) {
  const router = useRouter();
  const [requestKey] = useState(newRequestKey);
  const d = item?.due;
  const c = d?.currency ?? view.currency;
  const accounts = view.accounts.filter((a) => a.currency === c);
  const [values, setValues] = useState({
    dueType: d?.dueType ?? "",
    amount: d ? minorToInputString(d.amountMinor, c) : "",
    dueDate: d?.dueDate ?? view.today,
    description: d?.description ?? "",
    vehicleKind: d?.vehicleKind ?? "",
    issuedState: d?.issuedState ?? "",
    issuedCity: d?.issuedCity ?? "",
    payFromAccountId: d?.payFromAccountId && accounts.some((a) => a.id === d.payFromAccountId) ? d.payFromAccountId : "",
  });
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof typeof values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));
  const fine = values.dueType === "fine";
  const other = values.dueType === "other_statutory";

  function submit() {
    const input = { ...values, ...(fine ? {} : { vehicleKind: "", issuedState: "", issuedCity: "" }) };
    void save(() => (item ? editStatutoryDue(getSupabase(), { ...input, statutoryDueId: item.due.id }) : addStatutoryDue(getSupabase(), { ...input, idempotencyKey: requestKey })).catch(failed));
  }

  return (
    <View testID="statutory-form" style={sheetStyles.gap}>
      <Text style={text.bodySmall}>
        {item ? "The amount can't go below what is already paid." : "Income tax payable, a fine or another statutory due. Names only: no challan, RTO or vehicle numbers."}
      </Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      {item ? null : <Choice label="What is it?" options={STATUTORY_TYPE_OPTIONS} value={values.dueType} onChange={set("dueType")} error={errors.dueType} />}
      <TextField
        label={other ? "What it is" : "Description (optional)"}
        value={values.description}
        onChangeText={set("description")}
        placeholder={other ? "e.g. Property tax" : fine ? "e.g. Signal jump" : "e.g. Advance tax"}
        maxLength={120}
        hint="No challan, RTO or vehicle numbers"
        error={errors.description}
        autoComplete="off"
      />
      <MoneyField
        label="Amount"
        value={values.amount}
        onChange={set("amount")}
        currency={c}
        hint={item && item.paidMinor > 0 ? `At least ${money(item.paidMinor, c)}, already paid` : undefined}
        error={errors.amount}
      />
      <DateField label="Due date" value={values.dueDate} min={PAST_DATE} max={FAR_DATE} onChange={set("dueDate")} hint="A past date is fine if it is already overdue" error={errors.dueDate} />
      {fine ? (
        <>
          <SelectField label="Vehicle (optional)" value={values.vehicleKind} options={withNotGiven(STATUTORY_VEHICLE_OPTIONS)} onChange={set("vehicleKind")} error={errors.vehicleKind} searchPlaceholder="Search" />
          <SelectField
            label="Issued in state (optional)"
            value={values.issuedState}
            options={withNotGiven(INDIAN_STATES.map((s) => ({ value: s, label: s })))}
            onChange={set("issuedState")}
            error={errors.issuedState}
            searchPlaceholder="Search states"
          />
          <SelectField
            label="City (optional)"
            value={values.issuedCity}
            options={withNotGiven(INDIAN_CITIES.map((s) => ({ value: s, label: s })))}
            onChange={set("issuedCity")}
            error={errors.issuedCity}
            searchPlaceholder="Search cities"
          />
        </>
      ) : null}
      <SelectField
        label="Pay from (optional)"
        value={values.payFromAccountId}
        options={[{ value: NOT_GIVEN, label: "Not chosen" }, ...accounts.map((a) => ({ value: a.id, label: `${a.name} · ${money(a.balanceMinor, a.currency)}` }))]}
        onChange={set("payFromAccountId")}
        hint="Bank, Cash in hand or other account"
        error={errors.payFromAccountId}
        searchPlaceholder="Search accounts"
      />
      <Text style={text.caption}>Nothing is deducted until you confirm Paid.</Text>
      <Button label={busy ? "Saving…" : item ? "Save due" : "Add due"} fullWidth loading={busy} onPress={submit} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}
