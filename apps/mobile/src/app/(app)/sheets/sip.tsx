import {
  type Instrument,
  type InvestmentsView,
  type WriteResult,
  SEARCH_MIN_LENGTH,
  fullDate,
  fundDetailsLine,
  money,
  newRequestKey,
  saveSip,
  searchSipFunds,
  sipDayText,
  skipSipInstalment,
  stopSip,
} from "@fin-creador/api";
import { addDays, formatPriceScaled, minorToInputString, nextSipDate } from "@fin-creador/domain";
import { NO_ACCOUNT, SIP_NO_ACCOUNT_LABEL, sipFormSchema } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RotateCw } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { AccountChoice } from "@/components/investments/account-choice";
import { SipBlock, SipHistory } from "@/components/investments/parts";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { NETWORK_ERROR } from "@/lib/income-store";
import { type SipAction, useInvestmentsView } from "@/lib/investments-data";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { colors, dsText, fontFamily, fontSize, radius, spacing, text } from "@/theme";

// SIP sheet (14.8c): set up an SIP (on a held fund, or from the SIPs tab with a search over the
// funds that take SIPs; the fund need not be held), see its details and instalments, edit it (amount, end date, "Paid from"; the
// day and start stay), stop it, or skip one due instalment. Recording an instalment is the
// holding sheet (action "sip"). The web's wording (apps/web/components/investments/sip-form.tsx);
// the shared schema previews and the shared writers check everything again.

const PREVIEW_KEY = "00000000-0000-4000-8000-000000000000";
/** The pickers' latest date: SIPs can be set years ahead. */
const LATEST_DAYS = 365 * 40;

type ViewSip = InvestmentsView["sips"][number];

export default function SipSheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string; instrument?: string; on?: string }>();
  const raw = param(params.action);
  const action: SipAction = raw === "details" || raw === "edit" || raw === "stop" || raw === "skip" ? raw : "setup";
  const id = param(params.id);
  const instrumentId = param(params.instrument);
  const date = param(params.on) ?? "";
  const { state, refresh } = useInvestmentsView();
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const view = state.status === "ready" ? state.data : null;
  const sip = view && id ? view.sips.find((s) => s.id === id) : undefined;
  const instrument = view && action === "setup" && instrumentId ? view.groups.find((g) => g.instrument.id === instrumentId && g.instrument.kind === "fund")?.instrument : undefined;
  const title =
    action === "setup"
      ? "Set up SIP"
      : action === "details"
        ? (sip?.instrument.name ?? "SIP")
        : action === "edit"
          ? "Edit SIP"
          : action === "stop"
            ? "Stop this SIP?"
            : "Skip this instalment?";
  const missing = <FormMessage tone="error" message="We couldn't find that SIP. Go back and pull to refresh." />;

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
      ) : action === "setup" ? (
        instrumentId && !instrument ? missing : <SetUp view={view} instrument={instrument} />
      ) : !sip ? (
        missing
      ) : action === "details" ? (
        <Details view={view} sip={sip} refresh={refresh} />
      ) : action === "edit" ? (
        <SipForm view={view} instrument={sip.instrument} sip={sip} />
      ) : action === "stop" ? (
        <Stop sip={sip} />
      ) : sip.due.includes(date) ? (
        <Skip sip={sip} date={date} />
      ) : (
        <FormMessage tone="error" message="This instalment isn't due any more. Go back and pull to refresh." />
      )}
    </Sheet>
  );
}

type Values = { amount: string; dayOfMonth: string; startDate: string; endDate: string };

/** Set up: on a held fund straight away; from the SIPs tab, search the funds that take SIPs first. */
function SetUp({ view, instrument }: { view: InvestmentsView; instrument?: Instrument }) {
  const [chosen, setChosen] = useState<Instrument | null>(instrument ?? null);
  if (!chosen) return <FundSearch onChoose={setChosen} />;
  return <SipForm view={view} instrument={chosen} onChange={instrument ? undefined : () => setChosen(null)} />;
}

type SearchState = { status: "idle" } | { status: "searching" } | { status: "done"; query: string; results: Instrument[] } | { status: "error"; message: string };

/** Open-ended funds that take SIPs (no closed-ended, interval, FMP or ETF schemes), with fund house, category and plan. */
function FundSearch({ onChoose }: { onChoose: (fund: Instrument) => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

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
        const result = await searchSipFunds(getSupabase(), q);
        if (request !== latest.current) return;
        setState(result.ok ? { status: "done", query: q, results: result.results } : { status: "error", message: result.message });
      } catch {
        if (request === latest.current) setState({ status: "error", message: NETWORK_ERROR });
      }
    }, 300);
  }

  return (
    <View style={styles.gap}>
      <TextField label="Search a mutual fund" hint="Scheme name, fund house, AMFI scheme code or ISIN" value={query} onChangeText={change} autoFocus autoCorrect={false} autoCapitalize="none" returnKeyType="search" />
      <View accessibilityLiveRegion="polite" style={styles.gap}>
        {state.status === "idle" ? <Text style={text.caption}>Only open-ended funds that take SIPs are listed: no closed-ended, interval, FMP or ETF schemes.</Text> : null}
        {state.status === "searching" ? <Text style={text.caption}>Searching…</Text> : null}
        {state.status === "error" ? <FormMessage tone="error" message={state.message} /> : null}
        {state.status === "done" && state.results.length === 0 ? <Text style={text.caption}>{`No fund that takes SIPs matches “${state.query}”.`}</Text> : null}
        {state.status === "done"
          ? state.results.map((i) => (
              <Pressable
                key={i.id}
                accessibilityRole="button"
                accessibilityLabel={`${i.name}, ${fundDetailsLine(i)}, NAV ${formatPriceScaled(i.lastPriceScaled)} on ${fullDate(i.priceDate)}`}
                onPress={() => onChoose(i)}
                style={({ pressed }) => [styles.result, pressed && styles.pressed]}
              >
                <Text style={dsText.bodyStrong}>{i.name}</Text>
                <Text style={text.caption}>{fundDetailsLine(i) || `AMFI ${i.sourceCode}`}</Text>
                <Text style={text.caption}>{`NAV ${formatPriceScaled(i.lastPriceScaled)} on ${fullDate(i.priceDate)}`}</Text>
              </Pressable>
            ))
          : null}
      </View>
      <Button label="Cancel" variant="secondary" fullWidth onPress={() => router.back()} />
    </View>
  );
}

/** Details: the SIP with Record, Skip, Edit, Pause or Resume, Stop, and its instalments. */
function Details({ view, sip, refresh }: { view: InvestmentsView; sip: ViewSip; refresh: () => Promise<void> }) {
  const { save, busy, formError } = useSave();
  const quick = (write: () => Promise<WriteResult>) =>
    void save(() => write().catch(() => ({ status: "error" as const, message: NETWORK_ERROR })), { close: false }).then(() => refresh());
  return (
    <View style={styles.gap}>
      {fundDetailsLine(sip.instrument) ? <Text style={text.caption}>{fundDetailsLine(sip.instrument)}</Text> : null}
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <SipBlock sip={sip} fundName={sip.instrument.name} today={view.today} busy={busy} quick={quick} />
      <Text style={text.caption}>{`Invested through this SIP: ${money(sip.investedMinor, "INR")}`}</Text>
      <SipHistory sip={sip} />
    </View>
  );
}

function SipForm({ view, instrument, sip, onChange }: { view: InvestmentsView; instrument: Instrument; sip?: ViewSip; onChange?: () => void }) {
  const router = useRouter();
  const [requestKey] = useState(newRequestKey);
  const [values, setValues] = useState<Values>(() =>
    sip
      ? { amount: minorToInputString(sip.amountMinor, "INR"), dayOfMonth: String(sip.dayOfMonth), startDate: sip.startDate, endDate: sip.endDate ?? "" }
      : { amount: "", dayOfMonth: String(Number(view.today.slice(8, 10))), startDate: view.today, endDate: "" },
  );
  const [accountId, setAccountId] = useState<string>(() => (sip ? (sip.accountId ?? NO_ACCOUNT) : (view.defaultBuyAccountId ?? NO_ACCOUNT)));
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof Values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));

  const preview = useMemo(() => {
    if (sip) return null;
    const parsed = sipFormSchema({ today: view.today }).safeParse({ ...values, accountId, sipId: "", instrumentId: instrument.id, idempotencyKey: PREVIEW_KEY });
    if (!parsed.success) return null;
    const first = nextSipDate({ dayOfMonth: parsed.data.dayOfMonth!, startDate: parsed.data.startDate!, endDate: parsed.data.endDate }, parsed.data.startDate!);
    return { amountMinor: parsed.data.amountMinor, first };
  }, [sip, values, accountId, view.today, instrument.id]);

  const submit = () =>
    void save(() =>
      saveSip(getSupabase(), { ...values, accountId, sipId: sip?.id ?? "", instrumentId: sip ? "" : instrument.id, idempotencyKey: sip ? "" : requestKey }).catch(() => ({
        status: "error" as const,
        message: NETWORK_ERROR,
      })),
    );

  return (
    <View style={styles.gap}>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <View style={styles.chosen}>
        <View style={styles.flex}>
          <Text style={dsText.bodyStrong}>{instrument.name}</Text>
          {fundDetailsLine(instrument) ? <Text style={text.caption}>{fundDetailsLine(instrument)}</Text> : null}
        </View>
        {onChange ? <Button label="Change" variant="secondary" onPress={onChange} accessibilityLabel={`Change ${instrument.name}`} /> : null}
      </View>
      <TextField label="SIP amount (₹)" value={values.amount} onChangeText={set("amount")} error={errors.amount} placeholder="e.g. 5,000" keyboardType="decimal-pad" autoFocus={!sip} />
      {sip ? (
        <Text style={text.bodySmall}>{`${sipDayText(sip.dayOfMonth)} every month, from ${fullDate(sip.startDate)}. The day and start date stay.`}</Text>
      ) : (
        <>
          <TextField
            label="SIP day of the month"
            value={values.dayOfMonth}
            onChangeText={set("dayOfMonth")}
            error={errors.dayOfMonth}
            hint="1 to 31. In shorter months, the last day."
            keyboardType="number-pad"
          />
          <DateField label="Start from" value={values.startDate} min={view.today} max={addDays(view.today, LATEST_DAYS)} onChange={set("startDate")} error={errors.startDate} />
        </>
      )}
      {values.endDate === "" ? (
        <Button label="Add an end date" variant="secondary" onPress={() => set("endDate")(addDays(sip?.next ?? values.startDate, 365))} />
      ) : (
        <>
          <DateField label="End date" value={values.endDate} max={addDays(view.today, LATEST_DAYS)} onChange={set("endDate")} error={errors.endDate} />
          <Button label="No end date" variant="secondary" onPress={() => set("endDate")("")} />
        </>
      )}
      <AccountChoice
        label="Paid from"
        accounts={view.accounts}
        value={accountId}
        error={errors.accountId}
        onChange={setAccountId}
        noneLabel={SIP_NO_ACCOUNT_LABEL}
        noneHint="Recording an instalment won't change any balance, and it isn't counted in Safe to spend."
        accountHint="Each instalment you record moves to Investments: not counted as spending."
      />
      <Text style={text.caption}>Nothing is bought by itself. On the SIP day it shows as due; record it with the units or NAV from the fund&apos;s SMS, or skip it.</Text>
      <View accessibilityLiveRegion="polite" style={styles.preview}>
        {preview ? (
          <>
            <Text style={styles.previewAmount}>{`${money(preview.amountMinor, "INR")} a month`}</Text>
            <Text style={text.caption}>{preview.first ? `First on ${fullDate(preview.first)}` : "No instalment before the end date"}</Text>
          </>
        ) : (
          <Text style={text.caption}>{sip ? "Changes apply to instalments not yet recorded." : "Enter the amount, day and start to see the first instalment."}</Text>
        )}
      </View>
      <Button label={busy ? "Saving…" : sip ? "Save changes" : "Set up SIP"} fullWidth loading={busy} onPress={submit} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

function Stop({ sip }: { sip: ViewSip }) {
  const router = useRouter();
  const { save, busy, formError } = useSave();
  const run = () => void save(() => stopSip(getSupabase(), { sipId: sip.id }).catch(() => ({ status: "error" as const, message: NETWORK_ERROR })));
  return (
    <View style={styles.gap}>
      <Text style={dsText.bodyStrong}>{`${sip.instrument.name}, ${money(sip.amountMinor, "INR")} a month`}</Text>
      <Text style={text.body}>
        {sip.due.length > 0
          ? "It ends today. Instalments already due stay due until you record or skip them. Purchases already recorded stay."
          : "It ends today; purchases already recorded stay. With none recorded yet, the SIP is removed."}
      </Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <Button label={busy ? "Stopping…" : "Stop SIP"} fullWidth loading={busy} onPress={run} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

function Skip({ sip, date }: { sip: ViewSip; date: string }) {
  const router = useRouter();
  // One key per opened sheet: a retry skips once.
  const [idempotencyKey] = useState(newRequestKey);
  const { save, busy, formError } = useSave();
  const run = () =>
    void save(() => skipSipInstalment(getSupabase(), { sipId: sip.id, date, idempotencyKey }).catch(() => ({ status: "error" as const, message: NETWORK_ERROR })));
  return (
    <View style={styles.gap}>
      <Text style={dsText.bodyStrong}>{`${sip.instrument.name}, ${fullDate(date)}`}</Text>
      <Text style={text.body}>Nothing is bought and no money moves. You can undo it from the SIP on Investments.</Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <Button label={busy ? "Skipping…" : "Skip instalment"} fullWidth loading={busy} onPress={run} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: spacing[10], alignItems: "center" },
  gap: { gap: spacing[4] },
  chosen: { flexDirection: "row", alignItems: "flex-start", gap: spacing[3], padding: spacing[3], borderRadius: radius.control, backgroundColor: colors.canvas },
  flex: { flex: 1, gap: 2 },
  result: { gap: 2, padding: spacing[3], borderRadius: radius.control, borderWidth: 1, borderColor: colors.line, minHeight: 44 },
  pressed: { backgroundColor: colors.canvas },
  preview: { gap: 4, padding: spacing[4], borderRadius: radius.control, backgroundColor: colors.canvas },
  previewAmount: { fontFamily: fontFamily.heading, fontSize: fontSize["2xl"], color: colors.ink, fontVariant: ["tabular-nums"] },
});
