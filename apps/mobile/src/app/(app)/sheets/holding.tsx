import {
  type HoldingItem,
  type Instrument,
  type InstrumentKind,
  type InvestmentsView,
  SEARCH_MIN_LENGTH,
  deleteHolding,
  fullDate,
  money,
  newRequestKey,
  saveHolding,
  searchInstruments,
  setHoldingArchived,
} from "@fin-creador/api";
import { formatPriceScaled, formatUnits, holdingFigures, minorToInputString, scaledToInputString } from "@fin-creador/domain";
import { NO_ACCOUNT, SIP_NO_ACCOUNT_LABEL, holdingFormSchema } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RotateCw } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { Tag } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { Segmented } from "@/components/segmented";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { AccountChoice } from "@/components/investments/account-choice";
import { ProfitLine } from "@/components/investments/parts";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { NETWORK_ERROR } from "@/lib/income-store";
import { type HoldingAction, useInvestmentsView } from "@/lib/investments-data";
import { KIND_LABEL, priceLine, recordName } from "@/lib/investments-text";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { colors, dsText, fontFamily, fontSize, radius, spacing, text } from "@/theme";

// Holding sheet (Sprint 13c PR 6): add a record in two steps (search the fund or share, then
// units, buy price and date), edit one (the instrument stays), archive, or delete one
// permanently. From 14.8b "Add more" (action "more") opens the form on a holding's instrument,
// and a fund can be entered by the amount paid with the units or the NAV (the NAV we hold is used
// when it is the buy date's); "Paid from" names the account (or "Already own this"). The web's wording (apps/web/components/investments/holding-form.tsx); the
// preview uses the shared schema and domain maths the writer uses, and the shared writers check
// everything again. A failed save, offline included, keeps what was typed. "Record this SIP"
// (14.8c, action "sip" with `sip` and `on`) opens it on the SIP's fund by amount, with the SIP's
// amount, date and account filled in.

const PREVIEW_KEY = "00000000-0000-4000-8000-000000000000";
const SEARCH_DELAY_MS = 300;

const SEARCH_TEXT: Record<InstrumentKind | "any", { label: string; hint: string; none: string; title: string }> = {
  any: { label: "Search a fund or share", hint: "Name, ticker, scheme or scrip code, or ISIN", none: "funds and shares", title: "Add holding" },
  share: { label: "Search a share", hint: "Name, ticker, BSE scrip code or ISIN", none: "shares", title: "Add share" },
  fund: { label: "Search a mutual fund", hint: "Scheme name, AMFI scheme code or ISIN", none: "mutual funds", title: "Add mutual fund" },
  etf: { label: "Search an ETF", hint: "Name, ticker, BSE scrip code or ISIN", none: "ETFs", title: "Add ETF" },
};

const codeLine = (i: Instrument) => [i.source === "bse" ? `BSE ${i.sourceCode}` : `AMFI ${i.sourceCode}`, i.symbol, i.isin].filter(Boolean).join(" · ");

const isKind = (k: string): k is InstrumentKind => k === "share" || k === "fund" || k === "etf";

export default function HoldingSheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string; kind?: string; instrument?: string; sip?: string; on?: string }>();
  const raw = param(params.action);
  const action: HoldingAction = raw === "more" || raw === "edit" || raw === "archive" || raw === "delete" || raw === "sip" ? raw : "add";
  const sipId = param(params.sip);
  const sipDate = param(params.on) ?? "";
  const instrumentId = param(params.instrument);
  const id = param(params.id);
  const rawKind = param(params.kind) ?? "";
  const kind = isKind(rawKind) ? rawKind : undefined;
  const { state, refresh } = useInvestmentsView();
  // Read again on open: the record may have changed on another device since the list loaded.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const view = state.status === "ready" ? state.data : null;
  const item = view && id ? [...view.groups.flatMap((g) => g.records), ...view.archived].find((h) => h.id === id) : undefined;
  const preset = view && action === "more" ? view.groups.find((g) => g.instrument.id === instrumentId)?.instrument : undefined;
  // Only an instalment still due can be recorded (it may have been recorded on another device).
  const sip = view && action === "sip" ? view.sips.find((x) => x.id === sipId && x.due.includes(sipDate)) : undefined;
  const title =
    action === "sip"
      ? `Record SIP: ${sip?.instrument.name ?? "fund"}`
      : action === "add"
      ? SEARCH_TEXT[kind ?? "any"].title
      : action === "more"
        ? `Add more: ${preset?.name ?? "holding"}`
        : action === "edit"
          ? `Edit ${item?.instrument.name ?? "holding"}`
          : action === "archive"
            ? "Archive this purchase?"
            : "Delete this purchase permanently?";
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
      ) : action === "sip" ? (
        sip ? (
          <HoldingForm
            view={view}
            preset={sip.instrument}
            sip={{ sipId: sip.id, date: sipDate, amountMinor: sip.amountMinor, accountId: sip.accountId }}
          />
        ) : (
          <FormMessage tone="error" message="This SIP instalment isn't due any more. Go back and pull to refresh." />
        )
      ) : action === "more" ? (
        preset ? <HoldingForm view={view} preset={preset} /> : <FormMessage tone="error" message="We couldn't find that holding. Go back and pull to refresh." />
      ) : action !== "add" && !item ? (
        <FormMessage tone="error" message="We couldn't find that holding. Go back and pull to refresh." />
      ) : action === "archive" || action === "delete" ? (
        <Confirm item={item!} archive={action === "archive"} />
      ) : (
        <HoldingForm view={view} item={action === "edit" ? item : undefined} kind={kind} />
      )}
    </Sheet>
  );
}

// ---- Add or edit ------------------------------------------------------------------------

type Values = { units: string; buyPrice: string; buyDate: string; amount: string };
type Entry = "units" | "amount";
const ENTRY_OPTIONS = [
  { value: "amount", label: "By amount" },
  { value: "units", label: "By units" },
] as const;

type SipInstalment = { sipId: string; date: string; amountMinor: number; accountId: string | null };

function HoldingForm({ view, item, preset, kind, sip }: { view: InvestmentsView; item?: HoldingItem; preset?: Instrument; kind?: InstrumentKind; sip?: SipInstalment }) {
  const router = useRouter();
  const [instrument, setInstrument] = useState<Instrument | null>(item?.instrument ?? preset ?? null);
  // A fund bought again (Add more) starts by amount; a new holding by units, as before.
  const [entry, setEntry] = useState<Entry>(preset ? "amount" : "units");
  const byAmount = !item && instrument?.kind === "fund" && entry === "amount";
  // One key per opened sheet; a retry after a failure reuses it, so the record is added once.
  const [requestKey] = useState(newRequestKey);
  const [values, setValues] = useState<Values>(() =>
    item
      ? { units: scaledToInputString(item.unitsScaled), buyPrice: scaledToInputString(item.buyPriceScaled), buyDate: item.buyDate, amount: "" }
      : sip
        ? { units: "", buyPrice: "", buyDate: sip.date, amount: minorToInputString(sip.amountMinor, "INR") }
        : { units: "", buyPrice: "", buyDate: view.today, amount: "" },
  );
  // "Paid from" (14.8b): a new buy starts on the last-used account (an SIP's on its own); none = "Already own this".
  const [accountId, setAccountId] = useState<string>(() =>
    item ? (item.accountId ?? NO_ACCOUNT) : sip ? (sip.accountId ?? NO_ACCOUNT) : (view.defaultBuyAccountId ?? NO_ACCOUNT),
  );
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof Values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));

  // By amount with neither units nor NAV: the NAV we hold counts only on its own date.
  const storedNav = byAmount && values.units.trim() === "" && values.buyPrice.trim() === "" && instrument?.priceDate === values.buyDate;
  const preview = useMemo(() => {
    if (!instrument) return null;
    const typed = storedNav ? { ...values, buyPrice: scaledToInputString(instrument.lastPriceScaled) } : values;
    const parsed = holdingFormSchema({ today: view.today }).safeParse({ ...typed, entry: byAmount ? "amount" : "units", holdingId: "", instrumentId: instrument.id, idempotencyKey: PREVIEW_KEY });
    if (!parsed.success) return null;
    return {
      unitsScaled: parsed.data.unitsScaled,
      ...holdingFigures({ instrumentId: instrument.id, unitsScaled: parsed.data.unitsScaled, buyPriceScaled: parsed.data.buyPriceScaled }, instrument.lastPriceScaled),
    };
  }, [instrument, values, view.today, byAmount, storedNav]);

  if (!instrument) return <InstrumentSearch kind={kind} onChoose={setInstrument} />;

  const submit = () =>
    void save(() =>
      saveHolding(getSupabase(), {
        ...values,
        entry: byAmount ? "amount" : "units",
        accountId,
        holdingId: item?.id ?? "",
        instrumentId: item ? "" : instrument.id,
        idempotencyKey: item ? "" : requestKey,
        sipId: sip?.sipId ?? "",
        sipDate: sip?.date ?? "",
      }).catch(() => ({
        status: "error" as const,
        message: NETWORK_ERROR,
      })),
    );

  return (
    <View style={styles.gap}>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      {errors.instrumentId ? <FormMessage tone="error" message={errors.instrumentId} /> : null}
      <View style={styles.chosen}>
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <Text style={[dsText.bodyStrong, styles.flex]}>{instrument.name}</Text>
            <Tag label={KIND_LABEL[instrument.kind]} />
          </View>
          <Text style={text.caption}>{codeLine(instrument)}</Text>
          <Text style={text.caption}>{priceLine(instrument, formatPriceScaled)}</Text>
        </View>
        {item || preset ? null : <Button label="Change" variant="secondary" onPress={() => setInstrument(null)} accessibilityLabel={`Change ${instrument.name}`} />}
      </View>
      {item ? <Text style={text.caption}>The fund or share stays the same; change the units, price or date.</Text> : null}
      {!item && instrument.kind === "fund" ? <Segmented label="Enter this purchase by" options={ENTRY_OPTIONS} value={entry} onChange={setEntry} /> : null}
      {byAmount ? (
        <>
          <TextField label="Amount paid (₹)" value={values.amount} onChangeText={set("amount")} error={errors.amount} placeholder="e.g. 5,000" keyboardType="decimal-pad" autoFocus />
          <DateField label="Buy date" value={values.buyDate} max={view.today} onChange={set("buyDate")} error={errors.buyDate} />
          <TextField label="Units (optional)" value={values.units} onChangeText={set("units")} error={errors.units} placeholder="From your statement" keyboardType="decimal-pad" />
          <TextField label="NAV (optional)" value={values.buyPrice} onChangeText={set("buyPrice")} error={errors.buyPrice} placeholder="e.g. 52.3456" keyboardType="decimal-pad" />
          <Text style={text.caption}>
            {instrument.priceDate === values.buyDate
              ? `Leave both empty to use the NAV of ${fullDate(instrument.priceDate)}: ${formatPriceScaled(instrument.lastPriceScaled)}.`
              : `We only have the NAV of ${fullDate(instrument.priceDate)}. For another date, enter the units from your statement or the NAV.`}
          </Text>
        </>
      ) : (
        <>
          <TextField label="Units" value={values.units} onChangeText={set("units")} error={errors.units} hint="Up to 4 decimals" placeholder="e.g. 12.5" keyboardType="decimal-pad" autoFocus={!item} />
          <TextField label="Buy price per unit (₹)" value={values.buyPrice} onChangeText={set("buyPrice")} error={errors.buyPrice} placeholder="e.g. 1,250.50" keyboardType="decimal-pad" />
          <DateField label="Buy date" value={values.buyDate} max={view.today} onChange={set("buyDate")} error={errors.buyDate} />
        </>
      )}
      <AccountChoice
        label="Paid from"
        accounts={view.accounts}
        value={accountId}
        error={errors.accountId}
        onChange={setAccountId}
        noneLabel={sip ? SIP_NO_ACCOUNT_LABEL : "Already own this (bought earlier)"}
        noneHint="Your bank balance won't change."
        accountHint="It moves to Investments: not counted as spending."
      />

      <View accessibilityLiveRegion="polite" style={styles.preview}>
        {preview ? (
          <>
            <Text style={text.caption}>{byAmount ? `${formatUnits(preview.unitsScaled)} units · invested` : "Invested"}</Text>
            <Text style={styles.previewAmount}>{money(preview.investedMinor, "INR")}</Text>
            {preview.valueMinor !== null && preview.profitMinor !== null ? (
              <View style={styles.titleRow}>
                <Text style={text.caption}>Value {money(preview.valueMinor, "INR")} at the last price ·</Text>
                <ProfitLine minor={preview.profitMinor} bps={preview.profitBps} />
              </View>
            ) : null}
          </>
        ) : (
          <Text style={text.caption}>{byAmount ? "Enter the amount and date to see the units." : "Enter units, buy price and date to see the invested amount."}</Text>
        )}
      </View>

      <Button label={busy ? "Saving…" : item ? "Save changes" : sip ? "Record SIP" : preset ? "Add purchase" : "Add holding"} fullWidth loading={busy} onPress={submit} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

type SearchState = { status: "idle" } | { status: "searching" } | { status: "done"; query: string; results: Instrument[] } | { status: "error"; message: string };

function InstrumentSearch({ kind, onChoose }: { kind?: InstrumentKind; onChoose: (instrument: Instrument) => void }) {
  const router = useRouter();
  const words = SEARCH_TEXT[kind ?? "any"];
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Searches a moment after typing stops; only the newest answer is shown.
  function change(next: string) {
    setQuery(next);
    clearTimeout(timer.current);
    const q = next.trim();
    const request = ++latest.current;
    if (q.length < SEARCH_MIN_LENGTH) {
      setState({ status: "idle" });
      return;
    }
    setState({ status: "searching" });
    timer.current = setTimeout(async () => {
      try {
        const result = await searchInstruments(getSupabase(), q, kind);
        if (request !== latest.current) return;
        setState(result.ok ? { status: "done", query: q, results: result.results } : { status: "error", message: result.message });
      } catch {
        if (request === latest.current) setState({ status: "error", message: NETWORK_ERROR });
      }
    }, SEARCH_DELAY_MS);
  }

  return (
    <View style={styles.gap}>
      <Text style={text.bodySmall}>Search the {kind === "fund" ? "mutual fund" : kind === "etf" ? "ETF" : kind === "share" ? "share" : "fund or share"}, then enter what you bought.</Text>
      <TextField label={words.label} hint={words.hint} value={query} onChangeText={change} autoFocus autoCorrect={false} autoCapitalize="none" returnKeyType="search" />
      <View accessibilityLiveRegion="polite">
        {state.status === "searching" ? <Text style={text.caption}>Searching…</Text> : null}
        {state.status === "error" ? <FormMessage tone="error" message={state.message} /> : null}
        {state.status === "done" && state.results.length === 0 ? (
          <Text style={text.caption}>{`Nothing matches “${state.query}”. Only ${words.none} with a price in the last 30 days are listed.`}</Text>
        ) : null}
        {state.status === "done" && state.results.length > 0 ? (
          <View accessibilityLabel={`${state.results.length} ${state.results.length === 1 ? "result" : "results"}`} style={styles.results}>
            {state.results.map((i) => (
              <Pressable
                key={i.id}
                accessibilityRole="button"
                accessibilityLabel={`${i.name}, ${KIND_LABEL[i.kind]}, ${priceLine(i, formatPriceScaled)}`}
                onPress={() => onChoose(i)}
                style={({ pressed }) => [styles.result, pressed && styles.pressed]}
              >
                <View style={styles.flex}>
                  <View style={styles.titleRow}>
                    <Text style={[dsText.bodyStrong, styles.flex]}>{i.name}</Text>
                    <Tag label={KIND_LABEL[i.kind]} />
                  </View>
                  <Text style={text.caption} numberOfLines={1}>
                    {codeLine(i)}
                  </Text>
                </View>
                <View style={styles.price}>
                  <Text style={styles.priceText}>{formatPriceScaled(i.lastPriceScaled)}</Text>
                  <Text style={text.caption}>{fullDate(i.priceDate)}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      <Button label="Cancel" variant="secondary" fullWidth onPress={() => router.back()} />
    </View>
  );
}

// ---- Archive, delete --------------------------------------------------------------------

function Confirm({ item, archive }: { item: HoldingItem; archive: boolean }) {
  const router = useRouter();
  const { save, busy, formError } = useSave();
  const run = () =>
    void save(() =>
      (archive ? setHoldingArchived(getSupabase(), { holdingId: item.id, archived: true }) : deleteHolding(getSupabase(), { holdingId: item.id })).catch(() => ({
        status: "error" as const,
        message: NETWORK_ERROR,
      })),
    );
  return (
    <View style={styles.gap}>
      <Text style={dsText.bodyStrong}>{`${item.instrument.name}, ${recordName(item)}`}</Text>
      <Text style={text.body}>
        {archive
          ? "It moves to Archived and leaves the totals. You can restore it later."
          : `It is removed for good and the holding's units, average and profit are worked out again without it. This can't be undone. ${item.accountId ? "Its payment is removed too, so the account it was paid from gets the money back." : "Your accounts don't change."}`}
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
  flex: { flex: 1 },
  titleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing[2] },
  chosen: { flexDirection: "row", alignItems: "flex-start", gap: spacing[3], padding: spacing[3], borderRadius: radius.control, backgroundColor: colors.canvas },
  preview: { gap: 4, padding: spacing[4], borderRadius: radius.control, backgroundColor: colors.canvas },
  previewAmount: { fontFamily: fontFamily.heading, fontSize: fontSize["2xl"], color: colors.ink, fontVariant: ["tabular-nums"] },
  results: { gap: spacing[2] },
  result: { flexDirection: "row", alignItems: "flex-start", gap: spacing[3], padding: spacing[3], borderRadius: radius.control, borderWidth: 1, borderColor: colors.line, minHeight: 44 },
  pressed: { backgroundColor: colors.canvas },
  price: { alignItems: "flex-end", gap: 2 },
  priceText: { fontFamily: fontFamily.bodySemibold, fontSize: fontSize.sm, color: colors.ink, fontVariant: ["tabular-nums"] },
});
