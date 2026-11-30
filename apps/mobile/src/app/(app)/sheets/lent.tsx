import {
  type Lending,
  type LendingWriteResult,
  type LentReceipt,
  type LoansView,
  editLending,
  editLentReceipt,
  fullDate,
  lendMoney,
  money,
  newRequestKey,
  receiveLentMoney,
  removeLending,
  voidLendingEvent,
  writeOffLending,
} from "@fin-creador/api";
import { minorToInputString, parseAmount, shortfallMinor } from "@fin-creador/domain";
import { LENDING_NOTE_MAX, LENDING_PERSON_MAX, type PayingAccount, lendShortfallMessage } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RotateCw } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Switch, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { BalanceCard } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { MoneyField } from "@/components/money-field";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { NETWORK_ERROR } from "@/lib/income-store";
import { LEND_HINT } from "@/lib/lent-text";
import { type LentAction, useLoansView } from "@/lib/loans-data";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { colors, fontFamily, mobile, radius, spacing, text } from "@/theme";

// Money lent on the phone (13c PR 4b): one sheet for Lend money, Received money (and "Received
// the rest"), Edit, a receipt's Edit and Remove, "Won't get it back" with its Undo, and Remove.
// The web's dialogs (apps/web/components/lending), same wording; the shared writers
// (packages/api lending) check everything again, and the database once more. Lending lowers
// the account it came from (not an expense); money back raises the account it goes into (not
// income). Every save keeps one request key for the sheet's life, so a retry saves once.

const ACTIONS: readonly LentAction[] = ["lend", "receive", "edit", "editReceipt", "removeReceipt", "writeOff", "undo", "remove"];
const FAR_DATE = "2199-12-31";
const EYEBROW = "Money lent";
const failed = (): LendingWriteResult => ({ status: "error", message: NETWORK_ERROR });

export default function LentSheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string; event?: string }>();
  const raw = param(params.action) as LentAction | undefined;
  const action: LentAction = raw && ACTIONS.includes(raw) ? raw : "lend";
  const { state, refresh } = useLoansView();
  // Read again on open: money may have come back on another device since the list loaded.
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const view = state.status === "ready" ? state.data : null;
  const lending = view?.lent?.lendings.find((l) => l.id === param(params.id));
  const receipt = lending?.receipts.find((r) => r.eventId === param(params.event));

  return (
    <Sheet eyebrow={action === "lend" || !lending ? EYEBROW : lending.person} title={titleFor(action, lending)}>
      {state.status === "loading" ? (
        <View style={styles.center} accessibilityLabel="Loading money lent" accessibilityState={{ busy: true }}>
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : !view || !view.lent ? (
        <View style={styles.gap}>
          <FormMessage tone="error" message={state.status === "offline" ? "We couldn't load money lent. Check your connection and try again." : "We couldn't load money lent. Please try again."} />
          <Button label="Try again" variant="secondary" icon={RotateCw} onPress={() => void refresh()} />
        </View>
      ) : action === "lend" ? (
        <LendForm view={view} />
      ) : !lending ? (
        <FormMessage tone="error" message="We couldn't find that entry. Go back and pull to refresh." />
      ) : (
        <LendingAction action={action} view={view} lending={lending} receipt={receipt} />
      )}
    </Sheet>
  );
}

function titleFor(action: LentAction, l: Lending | undefined): string {
  if (!l || action === "lend") return "Lend money";
  switch (action) {
    case "receive":
      return `Received money from ${l.person}`;
    case "edit":
      return `Edit the money lent to ${l.person}`;
    case "editReceipt":
      return "Edit money received";
    case "removeReceipt":
      return "Remove this money received?";
    case "writeOff":
      return "Won't get it back?";
    case "undo":
      return "Undo “won't get it back”?";
    case "remove":
      return `Remove the money lent to ${l.person}?`;
  }
}

function LendingAction({ action, view, lending: l, receipt }: { action: Exclude<LentAction, "lend">; view: LoansView; lending: Lending; receipt: LentReceipt | undefined }) {
  const c = l.currency;
  switch (action) {
    case "receive":
      return l.status === "open" ? <ReceiveForm view={view} lending={l} /> : <FormMessage tone="info" message="Nothing is owed on this any more." />;
    case "edit":
      return <EditForm view={view} lending={l} />;
    case "editReceipt":
    case "removeReceipt":
      if (!receipt) return <FormMessage tone="info" message="This money received is no longer there. It may have been removed on another device." />;
      return action === "editReceipt" ? (
        <ReceiveForm view={view} lending={l} receipt={receipt} />
      ) : (
        <Confirm
          body={`${money(receipt.amountMinor, c)} received ${fullDate(receipt.receivedOn)} into ${receipt.accountName}. It comes out of that account and is owed to you again.`}
          label="Remove"
          pending="Removing…"
          write={(key) => voidLendingEvent(getSupabase(), { eventId: receipt.eventId, idempotencyKey: key, kind: "received" })}
        />
      );
    case "writeOff":
      return l.status !== "open" ? (
        <FormMessage tone="info" message="Nothing is owed on this any more." />
      ) : (
        <Confirm
          body={`${money(l.owedMinor, c)} still owed becomes an expense today, in "Money not returned". You can undo this.`}
          label="Won't get it back"
          pending="Saving…"
          write={(key) => writeOffLending(getSupabase(), { lendingId: l.id, idempotencyKey: key })}
        />
      );
    case "undo":
      return !l.writeOffEventId ? (
        <FormMessage tone="info" message="This isn't marked “won't get it back” any more." />
      ) : (
        <Confirm
          body={`The ${money(l.writtenOffMinor, c)} expense is removed and it's owed to you again.`}
          label="Undo"
          pending="Undoing…"
          write={(key) => voidLendingEvent(getSupabase(), { eventId: l.writeOffEventId ?? "", idempotencyKey: key, kind: "written_off" })}
        />
      );
    case "remove":
      return (
        <Confirm
          body={`For an entry made by mistake: ${money(l.lentMinor, c)} goes back into ${l.fromAccountName}. Its history stays in Activity.`}
          label="Remove"
          pending="Removing…"
          write={(key) => removeLending(getSupabase(), { lendingId: l.id, idempotencyKey: key })}
        />
      );
  }
}

/** A confirm: the consequence in words, then the action. One request key per opened sheet. */
function Confirm({ body, label, pending, write }: { body: string; label: string; pending: string; write: (key: string) => Promise<LendingWriteResult> }) {
  const router = useRouter();
  const [key] = useState(newRequestKey);
  const { save, busy, formError } = useSave();
  return (
    <View style={styles.gap}>
      <Text style={text.body}>{body}</Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <Button label={busy ? pending : label} fullWidth loading={busy} onPress={() => void save(() => write(key).catch(failed))} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

const accountOptions = (accounts: readonly PayingAccount[]) => accounts.map((a) => ({ value: a.id, label: `${a.name} · ${money(a.balanceMinor, a.currency)}` }));

const NO_ACCOUNTS = "Add a bank, cash or other account on the Income screen first.";

/** The shortfall warning with its hint; the form's button becomes "Lend anyway". */
function Shortfall({ warning }: { warning: string }) {
  return (
    <View accessibilityRole="alert" style={styles.warning}>
      <Text style={styles.warningTitle}>{warning}.</Text>
      <Text style={text.bodySmall}>{LEND_HINT}</Text>
    </View>
  );
}

/** Who it was lent to: first on Lend money and Edit. */
function PersonField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  return <TextField label="Lent to" value={value} onChangeText={onChange} hint="A name only, no numbers" maxLength={LENDING_PERSON_MAX} error={error} autoComplete="off" />;
}

/** The optional return date and the note: last on Lend money and Edit. */
function ReturnFields({
  values,
  set,
  errors,
  minExpected,
  today,
}: {
  values: { expectedOn: string; note: string };
  set: (name: "expectedOn" | "note") => (value: string) => void;
  errors: Record<string, string>;
  minExpected: string;
  today: string;
}) {
  const hasDate = values.expectedOn !== "";
  return (
    <>
      <View style={styles.switchRow}>
        <Text style={[text.body, styles.flex]}>Expected back on a date</Text>
        <Switch
          value={hasDate}
          onValueChange={(on) => set("expectedOn")(on ? (minExpected > today ? minExpected : today) : "")}
          accessibilityLabel="Expected back on a date"
          trackColor={{ true: colors.ink, false: colors.lineStrong }}
          thumbColor={colors.surface}
        />
      </View>
      {hasDate ? (
        <DateField
          label="Expected back"
          value={values.expectedOn}
          min={minExpected}
          max={FAR_DATE}
          onChange={set("expectedOn")}
          hint="We remind you the day before, on the day and once it's overdue."
          error={errors.expectedOn}
        />
      ) : errors.expectedOn ? (
        <FormMessage tone="error" message={errors.expectedOn} />
      ) : null}
      <TextField label="Note (optional)" value={values.note} onChangeText={set("note")} maxLength={LENDING_NOTE_MAX} error={errors.note} autoComplete="off" />
    </>
  );
}

function LendForm({ view }: { view: LoansView }) {
  const router = useRouter();
  const currency = view.currency;
  const accounts = view.accounts.filter((a) => a.currency === currency);
  const [requestKey] = useState(newRequestKey);
  const [values, setValues] = useState({ person: "", amount: "", accountId: accounts[0]?.id ?? "", lentOn: view.today, expectedOn: "", note: "" });
  const [serverShort, setServerShort] = useState<string | null>(null);
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof typeof values) => (value: string) => {
    if (name === "amount" || name === "accountId") setServerShort(null);
    setValues((v) => ({ ...v, [name]: value }));
  };
  if (accounts.length === 0) return <FormMessage tone="info" message={NO_ACCOUNTS} />;

  const amount = parseAmount(values.amount, currency);
  const account = accounts.find((a) => a.id === values.accountId);
  const short = amount.ok && account ? shortfallMinor(account.balanceMinor, amount.minor) : 0;
  const warning = serverShort ?? (short > 0 && account ? lendShortfallMessage(short, account.name, currency) : null);

  async function submit(allowShortfall: boolean) {
    const r = await save(() => lendMoney(getSupabase(), { ...values, allowShortfall: allowShortfall ? "true" : "", idempotencyKey: requestKey }).catch(failed));
    if (r.status === "error" && (r as LendingWriteResult & { shortfallMinor?: number }).shortfallMinor) setServerShort(r.fieldErrors?.accountId ?? r.message);
  }

  return (
    <View testID="lend-form" style={styles.gap}>
      <Text style={text.bodySmall}>Money you gave someone and expect back.</Text>
      {formError && !serverShort ? <FormMessage tone="error" message={formError} /> : null}
      <PersonField value={values.person} onChange={set("person")} error={errors.person} />
      <MoneyField label="Amount" value={values.amount} onChange={set("amount")} currency={currency} error={errors.amount} />
      <SelectField
        label="Lent from"
        value={values.accountId}
        options={accountOptions(accounts)}
        onChange={set("accountId")}
        hint="Bank, cash and other accounts, with balances"
        error={serverShort ? undefined : errors.accountId}
        searchPlaceholder="Search accounts"
      />
      {account && amount.ok ? (
        <BalanceCard title="Lent from" account={account.name} beforeMinor={account.balanceMinor} afterMinor={account.balanceMinor - amount.minor} currency={currency} />
      ) : null}
      <DateField label="Lent on" value={values.lentOn} max={view.today} onChange={set("lentOn")} error={errors.lentOn} />
      <ReturnFields values={values} set={set} errors={errors} minExpected={values.lentOn || view.today} today={view.today} />
      <Text style={text.caption}>It comes out of the account but isn&apos;t spending. It counts in net worth as “Owed to you” until it&apos;s back.</Text>
      {warning ? <Shortfall warning={warning} /> : null}
      <Button label={busy ? "Saving…" : warning ? "Lend anyway" : "Lend money"} fullWidth loading={busy} onPress={() => void submit(Boolean(warning))} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

/**
 * Edit: the person, return date and note, and the amount, date or account it came from. Not
 * below what has come back; the amount can't change while "won't get it back" stands.
 */
function EditForm({ view, lending }: { view: LoansView; lending: Lending }) {
  const router = useRouter();
  const c = lending.currency;
  const accounts = view.accounts.filter((a) => a.currency === c);
  const [requestKey] = useState(newRequestKey);
  const start = {
    person: lending.person,
    expectedOn: lending.expectedOn ?? "",
    note: lending.note ?? "",
    amount: minorToInputString(lending.lentMinor, c),
    accountId: lending.fromAccountId,
    lentOn: lending.lentOn,
  };
  const [values, setValues] = useState(start);
  const [serverShort, setServerShort] = useState<string | null>(null);
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof typeof values) => (value: string) => {
    if (name === "amount" || name === "accountId" || name === "lentOn") setServerShort(null);
    setValues((v) => ({ ...v, [name]: value }));
  };
  const amount = parseAmount(values.amount, c);
  const changeMoney = (amount.ok ? amount.minor : -1) !== lending.lentMinor || values.accountId !== start.accountId || values.lentOn !== start.lentOn;
  const changeDetails = values.person.trim() !== start.person || values.expectedOn !== start.expectedOn || values.note.trim() !== start.note;
  const writtenOff = lending.status === "written_off";
  const account = accounts.find((a) => a.id === values.accountId);
  // The old amount goes back to its account when the entry is replaced.
  const available = account ? account.balanceMinor + (account.id === lending.fromAccountId ? lending.lentMinor : 0) : 0;
  const short = changeMoney && amount.ok && account ? shortfallMinor(available, amount.minor) : 0;
  const warning = serverShort ?? (short > 0 && account ? lendShortfallMessage(short, account.name, c) : null);
  // A return date already set may stay even when past; a new one is today or later.
  const minExpected = lending.expectedOn && lending.expectedOn < view.today ? lending.expectedOn : view.today;

  async function submit(allowShortfall: boolean) {
    const r = await save(() =>
      editLending(getSupabase(), {
        ...values,
        lendingId: lending.id,
        allowShortfall: allowShortfall ? "true" : "",
        idempotencyKey: requestKey,
        changeMoney: changeMoney ? "true" : "",
        changeDetails: changeDetails ? "true" : "",
        currentExpectedOn: lending.expectedOn ?? "",
      }).catch(failed),
    );
    if (r.status === "error" && (r as LendingWriteResult & { shortfallMinor?: number }).shortfallMinor) setServerShort(r.fieldErrors?.accountId ?? r.message);
  }

  return (
    <View style={styles.gap}>
      {formError && !serverShort ? <FormMessage tone="error" message={formError} /> : null}
      <PersonField value={values.person} onChange={set("person")} error={errors.person} />
      {writtenOff ? (
        <FormMessage tone="info" message="The amount and date can't change while it's marked “won't get it back”. Undo that first." />
      ) : (
        <>
          <MoneyField
            label="Amount lent"
            value={values.amount}
            onChange={set("amount")}
            currency={c}
            error={errors.amount}
            hint={lending.receivedMinor > 0 ? `At least ${money(lending.receivedMinor, c)}, what has come back` : undefined}
          />
          {accounts.length === 0 ? (
            <FormMessage tone="info" message={NO_ACCOUNTS} />
          ) : (
            <>
              <SelectField
                label="Lent from"
                value={values.accountId}
                options={accountOptions(accounts)}
                onChange={set("accountId")}
                error={serverShort ? undefined : errors.accountId}
                searchPlaceholder="Search accounts"
              />
              {changeMoney && account && amount.ok ? (
                <BalanceCard title="Lent from" account={account.name} beforeMinor={available} afterMinor={available - amount.minor} currency={c} />
              ) : null}
              <DateField label="Lent on" value={values.lentOn} max={view.today} onChange={set("lentOn")} error={errors.lentOn} />
            </>
          )}
        </>
      )}
      <ReturnFields values={values} set={set} errors={errors} minExpected={minExpected} today={view.today} />
      {warning ? <Shortfall warning={warning} /> : null}
      <Button label={busy ? "Saving…" : warning ? "Lend anyway" : "Save changes"} fullWidth loading={busy} onPress={() => void submit(Boolean(warning))} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

/**
 * Money received back, part or all, into a bank, cash or other account; or a receipt being
 * corrected. "Received the rest" fills in what is still owed.
 */
function ReceiveForm({ view, lending, receipt }: { view: LoansView; lending: Lending; receipt?: LentReceipt }) {
  const router = useRouter();
  const c = lending.currency;
  const accounts = view.accounts.filter((a) => a.currency === c);
  const [requestKey] = useState(newRequestKey);
  // For a correction, what is owed includes the receipt being changed.
  const owedMinor = lending.owedMinor + (receipt?.amountMinor ?? 0);
  const [values, setValues] = useState({
    amount: receipt ? minorToInputString(receipt.amountMinor, c) : "",
    accountId: receipt?.accountId ?? (accounts.some((a) => a.id === lending.fromAccountId) ? lending.fromAccountId : (accounts[0]?.id ?? "")),
    receivedOn: receipt?.receivedOn ?? view.today,
  });
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof typeof values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));
  if (accounts.length === 0) return <FormMessage tone="info" message={NO_ACCOUNTS} />;
  const amount = parseAmount(values.amount, c);
  const isRest = amount.ok && amount.minor === owedMinor;

  return (
    <View style={styles.gap}>
      <Text style={text.bodySmall}>
        {receipt ? "The entry is replaced; its history stays in Activity." : `Lent ${money(lending.lentMinor, c)}; still owed ${money(lending.owedMinor, c)}.`}
      </Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <MoneyField label="Amount received" value={values.amount} onChange={set("amount")} currency={c} error={errors.amount} hint={`Still owed ${money(owedMinor, c)}`} />
      {!isRest ? (
        <View style={styles.start}>
          <Button label={`Received the rest (${money(owedMinor, c)})`} variant="secondary" onPress={() => set("amount")(minorToInputString(owedMinor, c))} />
        </View>
      ) : null}
      <SelectField label="Received into" value={values.accountId} options={accountOptions(accounts)} onChange={set("accountId")} error={errors.accountId} searchPlaceholder="Search accounts" />
      <DateField label="Received on" value={values.receivedOn} min={lending.lentOn} max={view.today} onChange={set("receivedOn")} error={errors.receivedOn} />
      <Text style={text.caption}>It goes into the account but isn&apos;t income. Once nothing is owed, it moves to Settled.</Text>
      <Button
        label={busy ? "Saving…" : receipt ? "Save" : isRest ? "Received the rest" : "Received"}
        fullWidth
        loading={busy}
        onPress={() =>
          void save(() =>
            (receipt
              ? editLentReceipt(getSupabase(), { ...values, eventId: receipt.eventId, idempotencyKey: requestKey })
              : receiveLentMoney(getSupabase(), { ...values, lendingId: lending.id, idempotencyKey: requestKey })
            ).catch(failed),
          )
        }
      />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: spacing[10], alignItems: "center" },
  gap: { gap: spacing[4] },
  flex: { flex: 1 },
  start: { alignSelf: "flex-start" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: 44 },
  warning: { gap: 4, padding: spacing[3], borderRadius: radius.control, backgroundColor: mobile.categoryTints.peach },
  warningTitle: { ...text.bodySmall, fontFamily: fontFamily.bodySemibold, color: mobile.colors.warning },
});
