import { type DepositItem, type InvestmentsView, deleteFixedDeposit, fullDate, money, newRequestKey, saveFixedDeposit, setFixedDepositArchived } from "@fin-creador/api";
import { FD_DEFAULT_COMPOUNDING, FD_MAX_TENURE_MONTHS, addDays, addMonthsClamped, fdFigures, isIsoDate, minorToInputString } from "@fin-creador/domain";
import { FD_COMPOUNDING_OPTIONS, fixedDepositFormSchema } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RotateCw } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { MoneyField } from "@/components/money-field";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { NETWORK_ERROR } from "@/lib/income-store";
import { type DepositAction, useInvestmentsView } from "@/lib/investments-data";
import { FD_NOTE, depositName } from "@/lib/investments-text";
import { bpsToInput } from "@/lib/loans-text";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { colors, dsText, fontFamily, fontSize, radius, spacing, text } from "@/theme";

// Fixed deposit sheet (Sprint 13c PR 6): add, edit, archive, or delete an archived one
// permanently. The web's fields and wording (apps/web/components/investments/deposit-form.tsx);
// the preview uses the shared schema and the domain's exact FD maths, and the shared writers
// check everything again. INR only; not linked to accounts.

const PREVIEW_KEY = "00000000-0000-4000-8000-000000000000";
type Values = { bank: string; label: string; principal: string; rate: string; compounding: string; startDate: string; maturityDate: string };

const TITLES: Record<DepositAction, (name: string) => string> = {
  add: () => "Add fixed deposit",
  edit: (name) => `Edit ${name}`,
  archive: () => "Archive this fixed deposit?",
  delete: () => "Delete this fixed deposit permanently?",
};

export default function DepositSheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string }>();
  const raw = param(params.action);
  const action: DepositAction = raw === "edit" || raw === "archive" || raw === "delete" ? raw : "add";
  const id = param(params.id);
  const { state, refresh } = useInvestmentsView();
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const view = state.status === "ready" ? state.data : null;
  const deposit = view && id ? [...view.deposits, ...view.archivedDeposits].find((d) => d.id === id) : undefined;
  return (
    <Sheet eyebrow="Investments" title={TITLES[action](deposit?.label ?? deposit?.bank ?? "fixed deposit")}>
      {state.status === "loading" ? (
        <View style={styles.center} accessibilityLabel="Loading investments" accessibilityState={{ busy: true }}>
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : !view ? (
        <View style={styles.gap}>
          <FormMessage
            tone="error"
            message={state.status === "offline" ? "We couldn't load your investments. Check your connection and try again." : state.status === "error" ? state.message : ""}
          />
          <Button label="Try again" variant="secondary" icon={RotateCw} onPress={() => void refresh()} />
        </View>
      ) : action !== "add" && !deposit ? (
        <FormMessage tone="error" message="We couldn't find that fixed deposit. Go back and pull to refresh." />
      ) : action === "archive" || action === "delete" ? (
        <Confirm deposit={deposit!} archive={action === "archive"} />
      ) : (
        <DepositForm view={view} deposit={action === "edit" ? deposit : undefined} />
      )}
    </Sheet>
  );
}

function DepositForm({ view, deposit }: { view: InvestmentsView; deposit?: DepositItem }) {
  const router = useRouter();
  const today = view.today;
  // One key per opened sheet; a retry after a failure reuses it, so the deposit is added once.
  const [requestKey] = useState(newRequestKey);
  const [values, setValues] = useState<Values>(() =>
    deposit
      ? {
          bank: deposit.bank,
          label: deposit.label ?? "",
          principal: minorToInputString(deposit.principalMinor, "INR"),
          rate: bpsToInput(deposit.rateBps),
          compounding: deposit.compounding,
          startDate: deposit.startDate,
          maturityDate: deposit.maturityDate,
        }
      : // The picker needs a date: a year from today until the receipt's date is chosen.
        { bank: "", label: "", principal: "", rate: "", compounding: FD_DEFAULT_COMPOUNDING, startDate: today, maturityDate: addMonthsClamped(today, 12) },
  );
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof Values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));

  const preview = useMemo(() => {
    const parsed = fixedDepositFormSchema({ today }).safeParse({ ...values, depositId: "", idempotencyKey: PREVIEW_KEY });
    if (!parsed.success) return null;
    return { ...fdFigures(parsed.data, today), started: parsed.data.startDate < today };
  }, [values, today]);

  const start = isIsoDate(values.startDate) ? values.startDate : today;
  const submit = () =>
    void save(() =>
      saveFixedDeposit(getSupabase(), { ...values, depositId: deposit?.id ?? "", idempotencyKey: deposit ? "" : requestKey }).catch(() => ({
        status: "error" as const,
        message: NETWORK_ERROR,
      })),
    );

  return (
    <View style={styles.gap}>
      <Text style={text.bodySmall}>Use the figures on your deposit receipt.</Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <TextField label="Bank" value={values.bank} onChangeText={set("bank")} error={errors.bank} placeholder="e.g. State Bank of India" maxLength={80} autoFocus={!deposit} />
      <TextField label="Label (optional)" value={values.label} onChangeText={set("label")} error={errors.label} placeholder="e.g. Emergency fund" maxLength={40} />
      <MoneyField label="Principal" value={values.principal} onChange={set("principal")} currency="INR" error={errors.principal} />
      <TextField label="Interest rate (% a year)" value={values.rate} onChangeText={set("rate")} error={errors.rate} hint="Up to 2 decimals" placeholder="e.g. 7.25" keyboardType="decimal-pad" />
      <SelectField label="Interest added" value={values.compounding} options={[...FD_COMPOUNDING_OPTIONS]} onChange={set("compounding")} error={errors.compounding} searchPlaceholder="Search how often" />
      <DateField label="Start date" value={values.startDate} max={today} onChange={set("startDate")} error={errors.startDate} />
      <DateField
        label="Maturity date"
        value={values.maturityDate}
        min={addDays(start, 1)}
        max={addMonthsClamped(start, FD_MAX_TENURE_MONTHS)}
        onChange={set("maturityDate")}
        error={errors.maturityDate}
      />
      <Text style={text.caption}>{FD_NOTE}</Text>

      <View accessibilityLiveRegion="polite" style={styles.preview}>
        {preview ? (
          <>
            <Text style={text.caption}>Maturity value</Text>
            <Text style={styles.previewAmount}>{money(preview.maturityValueMinor, "INR")}</Text>
            <Text style={text.caption}>
              {`Interest ${money(preview.interestMinor, "INR")}`}
              {preview.started ? ` · ${preview.matured ? "Matured" : `Worth ${money(preview.accruedValueMinor, "INR")} today`}` : ""}
            </Text>
          </>
        ) : (
          <Text style={text.caption}>Enter the principal, rate and dates to see the maturity value.</Text>
        )}
      </View>

      <Button label={busy ? "Saving…" : deposit ? "Save changes" : "Add fixed deposit"} fullWidth loading={busy} onPress={submit} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

function Confirm({ deposit, archive }: { deposit: DepositItem; archive: boolean }) {
  const router = useRouter();
  const { save, busy, formError } = useSave();
  const run = () =>
    void save(() =>
      (archive ? setFixedDepositArchived(getSupabase(), { depositId: deposit.id, archived: true }) : deleteFixedDeposit(getSupabase(), { depositId: deposit.id })).catch(() => ({
        status: "error" as const,
        message: NETWORK_ERROR,
      })),
    );
  return (
    <View style={styles.gap}>
      <Text style={dsText.bodyStrong}>{depositName(deposit)}</Text>
      <Text style={text.caption}>{`Matures ${fullDate(deposit.maturityDate)}`}</Text>
      <Text style={text.body}>
        {archive
          ? "It moves to Archived and leaves the totals. You can restore it later."
          : "The record is removed for good. This can't be undone. Your accounts and their history don't change."}
      </Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <Button label={busy ? (archive ? "Archiving…" : "Deleting…") : archive ? "Archive" : "Delete permanently"} fullWidth loading={busy} onPress={run} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: spacing[10], alignItems: "center" },
  gap: { gap: spacing[4] },
  preview: { gap: 4, padding: spacing[4], borderRadius: radius.control, backgroundColor: colors.canvas },
  previewAmount: { fontFamily: fontFamily.heading, fontSize: fontSize["2xl"], color: colors.ink, fontVariant: ["tabular-nums"] },
});
