import { type HoldingGroup, type InvestmentsView, type SaleItem, deleteSale, fullDate, money, newRequestKey, saveSale } from "@fin-creador/api";
import { formatPriceScaled, formatUnits, saleGainMinor, scaledToInputString, tradeAmountMinor } from "@fin-creador/domain";
import { NO_ACCOUNT, saleFormSchema } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RotateCw } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { AccountChoice } from "@/components/investments/account-choice";
import { ProfitLine } from "@/components/investments/parts";
import { Segmented } from "@/components/segmented";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { NETWORK_ERROR } from "@/lib/income-store";
import { type SaleAction, useInvestmentsView } from "@/lib/investments-data";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { colors, dsText, fontFamily, fontSize, radius, spacing, text } from "@/theme";

// Sell sheet (14.8b), the web's SellForm (apps/web/components/investments/sell-form.tsx): units
// (or, for a fund, the amount received) at a price or NAV, a date, and "Received in" an account or
// none. Never more than held; the shared writer reads the units held again and the database checks
// date by date. The money comes back as a transfer, not income. Also edits and deletes a sale.

const PREVIEW_KEY = "00000000-0000-4000-8000-000000000000";
const ENTRY_OPTIONS = [
  { value: "units", label: "By units" },
  { value: "amount", label: "By amount" },
] as const;

export default function SellSheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string; instrument?: string }>();
  const raw = param(params.action);
  const action: SaleAction = raw === "edit" || raw === "delete" ? raw : "sell";
  const instrumentId = param(params.instrument);
  const saleId = param(params.id);
  const { state, refresh } = useInvestmentsView();
  // Read again on open: the holding may have changed on another device since the list loaded.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const view = state.status === "ready" ? state.data : null;
  const group = view?.groups.find((g) => (saleId ? g.sales.some((x) => x.id === saleId) : g.instrument.id === instrumentId));
  const sale = saleId ? group?.sales.find((x) => x.id === saleId) : undefined;
  const name = group?.instrument.name ?? "holding";
  const title = action === "sell" ? `Sell ${name}` : action === "edit" ? `Edit sale: ${name}` : "Delete this sale?";
  return (
    <Sheet eyebrow="Investments" title={title}>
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
      ) : !group || (action !== "sell" && !sale) ? (
        <FormMessage tone="error" message="We couldn't find that holding. Go back and pull to refresh." />
      ) : action === "delete" ? (
        <ConfirmDelete group={group} sale={sale!} />
      ) : (
        <SellForm view={view} group={group} sale={sale} />
      )}
    </Sheet>
  );
}

type Values = { units: string; price: string; soldOn: string; amount: string };

function SellForm({ view, group, sale }: { view: InvestmentsView; group: HoldingGroup; sale?: SaleItem }) {
  const router = useRouter();
  const { instrument } = group;
  const fund = instrument.kind === "fund";
  // What can be sold: the units held, plus this sale's own when editing it.
  const held = group.totalUnitsScaled + (sale?.unitsScaled ?? 0);
  const [entry, setEntry] = useState<"units" | "amount">("units");
  const byAmount = fund && !sale && entry === "amount";
  // One key per opened sheet; a retry after a failure reuses it, so the sale is added once.
  const [requestKey] = useState(newRequestKey);
  const [values, setValues] = useState<Values>(() =>
    sale
      ? { units: scaledToInputString(sale.unitsScaled), price: scaledToInputString(sale.priceScaled), soldOn: sale.soldOn, amount: "" }
      : { units: "", price: scaledToInputString(instrument.lastPriceScaled), soldOn: view.today, amount: "" },
  );
  const [accountId, setAccountId] = useState<string>(() => (sale ? (sale.accountId ?? NO_ACCOUNT) : (view.defaultSaleAccountId ?? NO_ACCOUNT)));
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof Values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));

  const preview = useMemo(() => {
    const parsed = saleFormSchema({ today: view.today, heldUnitsScaled: held }).safeParse({
      ...values,
      entry: byAmount ? "amount" : "units",
      saleId: "",
      instrumentId: instrument.id,
      idempotencyKey: PREVIEW_KEY,
    });
    if (!parsed.success) return null;
    const { unitsScaled, priceScaled } = parsed.data;
    return { unitsScaled, amountMinor: tradeAmountMinor(unitsScaled, priceScaled), gainMinor: saleGainMinor(unitsScaled, priceScaled, group.averageBuyPriceScaled) };
  }, [values, view.today, held, byAmount, instrument.id, group.averageBuyPriceScaled]);

  const submit = () =>
    void save(() =>
      saveSale(getSupabase(), {
        ...values,
        entry: byAmount ? "amount" : "units",
        accountId,
        saleId: sale?.id ?? "",
        instrumentId: sale ? "" : instrument.id,
        idempotencyKey: sale ? "" : requestKey,
      }).catch(() => ({ status: "error" as const, message: NETWORK_ERROR })),
    );

  return (
    <View style={styles.gap}>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <View style={styles.held}>
        <Text style={text.body}>{`You hold ${formatUnits(held)} units at an average of ${formatPriceScaled(group.averageBuyPriceScaled)}`}</Text>
        <Text style={text.caption}>{`${fund ? "Latest NAV" : "Last price"} ${formatPriceScaled(instrument.lastPriceScaled)} on ${fullDate(instrument.priceDate)}`}</Text>
      </View>
      {fund && !sale ? <Segmented label="Enter this sale by" options={ENTRY_OPTIONS} value={entry} onChange={setEntry} /> : null}
      {byAmount ? (
        <TextField label="Amount received (₹)" value={values.amount} onChangeText={set("amount")} error={errors.amount ?? errors.units} placeholder="e.g. 5,000" keyboardType="decimal-pad" autoFocus />
      ) : (
        <TextField label="Units sold" value={values.units} onChangeText={set("units")} error={errors.units} hint="Up to 4 decimals" placeholder="e.g. 20" keyboardType="decimal-pad" autoFocus={!sale} />
      )}
      <TextField label={fund ? "NAV per unit (₹)" : "Sale price per unit (₹)"} value={values.price} onChangeText={set("price")} error={errors.price} keyboardType="decimal-pad" />
      <DateField label="Sale date" value={values.soldOn} max={view.today} onChange={set("soldOn")} error={errors.soldOn} />
      <AccountChoice
        label="Received in"
        accounts={view.accounts}
        value={accountId}
        error={errors.accountId}
        onChange={setAccountId}
        noneLabel="Don't add to any account"
        noneHint="Use this if the money went somewhere you don't track."
        accountHint="It comes back from Investments: not counted as income."
      />

      <View accessibilityLiveRegion="polite" style={styles.preview}>
        {preview ? (
          <>
            <Text style={text.caption}>{byAmount ? `${formatUnits(preview.unitsScaled)} units · you receive` : "You receive"}</Text>
            <Text style={styles.previewAmount}>{money(preview.amountMinor, "INR")}</Text>
            <View style={styles.row}>
              <Text style={text.caption}>Realised</Text>
              <ProfitLine minor={preview.gainMinor} bps={null} />
            </View>
          </>
        ) : (
          <Text style={text.caption}>Enter the units, price and date to see what you receive.</Text>
        )}
      </View>

      <Button label={busy ? "Saving…" : sale ? "Save changes" : "Sell"} fullWidth loading={busy} onPress={submit} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

function ConfirmDelete({ group, sale }: { group: HoldingGroup; sale: SaleItem }) {
  const router = useRouter();
  const { save, busy, formError } = useSave();
  const run = () => void save(() => deleteSale(getSupabase(), { saleId: sale.id }).catch(() => ({ status: "error" as const, message: NETWORK_ERROR })));
  return (
    <View style={styles.gap}>
      <Text style={dsText.bodyStrong}>{`${group.instrument.name}, ${formatUnits(sale.unitsScaled)} units sold ${fullDate(sale.soldOn)}`}</Text>
      <Text style={text.body}>
        {`The units come back to the holding${sale.accountId ? " and the money received is taken out of the account again" : ""}. This can't be undone.`}
      </Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <Button label={busy ? "Deleting…" : "Delete sale"} fullWidth loading={busy} onPress={run} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: spacing[10], alignItems: "center" },
  gap: { gap: spacing[4] },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing[2] },
  held: { gap: 2, padding: spacing[3], borderRadius: radius.control, backgroundColor: colors.canvas },
  preview: { gap: 4, padding: spacing[4], borderRadius: radius.control, backgroundColor: colors.canvas },
  previewAmount: { fontFamily: fontFamily.heading, fontSize: fontSize["2xl"], color: colors.ink, fontVariant: ["tabular-nums"] },
});
