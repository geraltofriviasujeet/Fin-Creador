import {
  type CardItem,
  DIFFERENCE_CATEGORY_KEY,
  type LoansView,
  addCard,
  deleteCard,
  deleteStatement,
  editCard,
  enterStatement,
  fullDate,
  money,
  newRequestKey,
  setCardArchived,
} from "@fin-creador/api";
import { addMinor, cardDueDate, emisInCycle, latestStatementCycle, minorToInputString, parseAmount } from "@fin-creador/domain";
import { CARD_EMI_NOTE, CARD_ISSUERS, CARD_PRODUCTS, type CardIssuer } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { DateField } from "@/components/income/date-field";
import { Sheet } from "@/components/income/sheet";
import { Confirm, SheetLoading, SwitchRow, failed, sheetStyles } from "@/components/loans/sheet-parts";
import { MoneyField } from "@/components/money-field";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { param } from "@/lib/income-format";
import { type CardAction, findCard, useLoansView } from "@/lib/loans-data";
import { getSupabase } from "@/lib/supabase";
import { useSave } from "@/lib/use-save";
import { colors, fontFamily, fontSize, radius, spacing, text } from "@/theme";

// Credit cards on the phone (13c PR 5): add or edit a card, enter or delete a statement, archive
// and delete. The web's CardForm, StatementForm and confirms (apps/web/components/cards), same
// fields and wording; paying a card is the shared Pay sheet. The shared writers check
// everything again, and the database once more. Names only: never card numbers.

const ACTIONS: readonly CardAction[] = ["add", "edit", "statement", "deleteStatement", "archive", "delete"];
const OTHER = "__other";
const EYEBROW = "Card dues";

export default function CardSheet() {
  const params = useLocalSearchParams<{ action?: string; id?: string; statement?: string }>();
  const raw = param(params.action) as CardAction | undefined;
  const action: CardAction = raw && ACTIONS.includes(raw) ? raw : "add";
  const { state, refresh } = useLoansView();
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const view = state.status === "ready" ? state.data : null;
  const card = view ? findCard(view, param(params.id)) : undefined;
  const statement = card?.statements.find((s) => s.id === param(params.statement));

  const title = !card
    ? "Add card"
    : action === "edit"
      ? `Edit ${card.name}`
      : action === "statement"
        ? "Enter statement"
        : action === "deleteStatement"
          ? `Delete the statement of ${statement ? fullDate(statement.statementDate) : ""}?`
          : action === "archive"
            ? `Archive ${card.name}?`
            : action === "delete"
              ? `Delete ${card.name}?`
              : "Add card";
  return (
    <Sheet eyebrow={card && action !== "edit" && action !== "archive" && action !== "delete" ? card.name : EYEBROW} title={title}>
      {!view ? (
        <SheetLoading state={state} refresh={refresh} what="your cards" />
      ) : action === "add" ? (
        <CardForm currency={view.currency} />
      ) : !card ? (
        <FormMessage tone="error" message="We couldn't find that card. Go back and pull to refresh." />
      ) : (
        <CardAct action={action} view={view} card={card} statementId={statement?.id} />
      )}
    </Sheet>
  );
}

function CardAct({ action, view, card, statementId }: { action: Exclude<CardAction, "add">; view: LoansView; card: CardItem; statementId?: string }) {
  switch (action) {
    case "edit":
      return (
        <>
          <Text style={text.bodySmall}>What you owed when you added it stays as entered.</Text>
          <CardForm card={card} currency={view.currency} />
        </>
      );
    case "statement":
      return card.card.archivedAt !== null ? (
        <FormMessage tone="info" message="This card is archived. Restore it to enter a statement." />
      ) : (
        <StatementForm view={view} item={card} />
      );
    case "deleteStatement":
      return !statementId ? (
        <FormMessage tone="info" message="This statement is no longer there, or it has payments and can't be deleted." />
      ) : (
        <Confirm
          body="Its bill is removed, and so is the difference expense if one was recorded."
          label="Delete statement"
          pending="Deleting…"
          write={() => deleteStatement(getSupabase(), { statementId })}
        />
      );
    case "archive":
      return card.owedMinor !== 0 || card.creditMinor !== 0 ? (
        <FormMessage tone="info" message="Archive once the balance is zero." />
      ) : (
        <Confirm
          body="It moves to Archived: no reminders and no purchases until you restore it. Its history stays."
          label="Archive"
          pending="Archiving…"
          write={() => setCardArchived(getSupabase(), { cardId: card.card.id, archived: true, currency: card.card.currency })}
        />
      );
    case "delete":
      return card.hasHistory ? (
        <FormMessage tone="info" message="This card has purchases, statements or payments, so it can't be deleted. Archive it once the balance is zero." />
      ) : (
        <Confirm body="The card is removed for good. This can't be undone." label="Delete card" pending="Deleting…" write={() => deleteCard(getSupabase(), { cardId: card.card.id })} />
      );
  }
}

const isIssuer = (v: string): v is CardIssuer => (CARD_ISSUERS as readonly string[]).includes(v);

/** Add or edit a card: the issuer and the card from the lists (or typed under Other), limit and days. */
function CardForm({ card, currency }: { card?: CardItem; currency: string }) {
  const router = useRouter();
  const [requestKey] = useState(newRequestKey);
  const c = card?.card;
  const cur = c?.currency ?? currency;
  const listedIssuer = c && isIssuer(c.issuer) ? c.issuer : null;
  const listedProduct = c?.product && !c.productOther && listedIssuer && CARD_PRODUCTS[listedIssuer].includes(c.product) ? c.product : null;
  const [issuerChoice, setIssuerChoice] = useState<string>(c ? (listedIssuer ?? OTHER) : "");
  const [productChoice, setProductChoice] = useState<string>(c ? (listedProduct ?? (c.product ? OTHER : "")) : "");
  const [values, setValues] = useState({
    issuer: c && !listedIssuer ? c.issuer : "",
    product: c?.product && !listedProduct ? c.product : "",
    nickname: c?.nickname ?? "",
    limit: c ? minorToInputString(c.limitMinor, cur) : "",
    statementDay: c ? String(c.statementDay) : "",
    dueDay: c ? String(c.dueDay) : "",
    openingOwed: "",
  });
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof typeof values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));
  const issuer = issuerChoice === OTHER ? values.issuer : issuerChoice;
  const products = isIssuer(issuerChoice) ? CARD_PRODUCTS[issuerChoice] : [];
  // A typed issuer has no list: its card can only be typed.
  const productOther = issuerChoice === OTHER || productChoice === OTHER;
  const product = productOther ? values.product : productChoice;
  const typedName = values.product.trim().replace(/\s+/g, " ");

  function submit() {
    const input = { ...values, issuer, product, productOther: productOther && product ? "true" : "" };
    void save(() => (c ? editCard(getSupabase(), { ...input, cardId: c.id }) : addCard(getSupabase(), { ...input, idempotencyKey: requestKey })).catch(failed));
  }

  return (
    <View testID="card-form" style={sheetStyles.gap}>
      {c ? null : <Text style={text.bodySmall}>No card numbers: the issuer and the card&apos;s name are enough.</Text>}
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <SelectField
        label="Card issuer"
        value={issuerChoice}
        options={[...CARD_ISSUERS.map((i) => ({ value: i, label: i })), { value: OTHER, label: "Other" }]}
        onChange={(v) => {
          setIssuerChoice(v);
          setProductChoice("");
        }}
        error={issuerChoice === OTHER ? undefined : errors.issuer}
        searchPlaceholder="Search issuers"
      />
      {issuerChoice === OTHER ? (
        <TextField label="Issuer name" value={values.issuer} onChangeText={set("issuer")} maxLength={80} placeholder="e.g. IndusInd Bank" hint="No digits" error={errors.issuer} autoComplete="off" />
      ) : issuerChoice ? (
        <SelectField
          label="Card"
          value={productChoice}
          options={[...products.map((p) => ({ value: p, label: p })), { value: OTHER, label: "Other" }]}
          onChange={setProductChoice}
          error={productChoice === OTHER ? undefined : errors.product}
          searchPlaceholder="Search cards"
        />
      ) : null}
      {productOther ? (
        <TextField
          label="Card name"
          value={values.product}
          onChangeText={set("product")}
          maxLength={80}
          placeholder="e.g. Platinum"
          hint={typedName && issuer.trim() ? `Shown as “${issuer.trim()} ${typedName}”` : "As on the card, without numbers"}
          error={errors.product}
          autoComplete="off"
        />
      ) : null}
      <TextField label="Label if you hold two of the same card (optional)" value={values.nickname} onChangeText={set("nickname")} maxLength={40} placeholder="e.g. Travel" hint="No digits" error={errors.nickname} autoComplete="off" />
      <MoneyField label="Credit limit" value={values.limit} onChange={set("limit")} currency={cur} error={errors.limit} />
      <View style={sheetStyles.row}>
        <View style={sheetStyles.flex}>
          <TextField label="Statement day" value={values.statementDay} onChangeText={set("statementDay")} keyboardType="number-pad" maxLength={2} placeholder="1 to 31" hint="Day of the month" error={errors.statementDay} />
        </View>
        <View style={sheetStyles.flex}>
          <TextField label="Due day" value={values.dueDay} onChangeText={set("dueDay")} keyboardType="number-pad" maxLength={2} placeholder="1 to 31" hint="Before the statement day: the next month" error={errors.dueDay} />
        </View>
      </View>
      {c ? null : (
        <MoneyField
          label="Owed now"
          value={values.openingOwed}
          onChange={set("openingOwed")}
          currency={cur}
          placeholder="0"
          hint="What you owe today, including unbilled purchases. Not posted to any account."
          error={errors.openingOwed}
        />
      )}
      <Button label={busy ? "Saving…" : c ? "Save card" : "Add card"} fullWidth loading={busy} onPress={submit} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

/** Enter a statement: dates, total, minimum and card EMIs included; the bill is total minus EMIs. */
function StatementForm({ view, item }: { view: LoansView; item: CardItem }) {
  const router = useRouter();
  const [requestKey] = useState(newRequestKey);
  const { card } = item;
  const cur = card.currency;
  const categories = view.shortTerm?.expenseCategories ?? [];
  const startDate = item.statementToAdd ?? latestStatementCycle(card.statementDay, view.today).statementDate;
  const emis = (date: string) => {
    const minor = emisInCycle(item.linkedEmis, date, card.statementDay);
    return minor > 0 ? minorToInputString(minor, cur) : "";
  };
  const [values, setValues] = useState({
    statementDate: startDate,
    dueDate: cardDueDate(startDate, card.dueDay),
    total: "",
    minimum: "",
    emiIncluded: item.linkedEmis.length ? emis(startDate) : "",
    differenceCategoryId: categories.find((c) => c.systemKey === DIFFERENCE_CATEGORY_KEY)?.id ?? "",
  });
  const [recordDifference, setRecordDifference] = useState(false);
  const { save, busy, fieldErrors: errors, formError } = useSave();
  const set = (name: keyof typeof values) => (value: string) => setValues((v) => ({ ...v, [name]: value }));
  const total = parseAmount(values.total || "0", cur, { allowZero: true });
  const emi = parseAmount(values.emiIncluded || "0", cur, { allowZero: true });
  const bill = total.ok && emi.ok && emi.minor <= total.minor ? addMinor(total.minor, -emi.minor) : null;

  return (
    <View testID="statement-form" style={sheetStyles.gap}>
      <Text style={text.bodySmall}>Use the figures on your card statement.</Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <DateField
        label="Statement date"
        value={values.statementDate}
        max={view.today}
        onChange={(date) =>
          // The due date and EMIs follow the statement date until changed by hand.
          setValues((v) => ({
            ...v,
            statementDate: date,
            dueDate: v.dueDate === cardDueDate(v.statementDate, card.dueDay) ? cardDueDate(date, card.dueDay) : v.dueDate,
            emiIncluded: item.linkedEmis.length && v.emiIncluded === emis(v.statementDate) ? emis(date) : v.emiIncluded,
          }))
        }
        error={errors.statementDate}
      />
      <DateField label="Due date" value={values.dueDate} min={values.statementDate} max="2199-12-31" onChange={set("dueDate")} error={errors.dueDate} />
      <MoneyField label="Total due" value={values.total} onChange={set("total")} currency={cur} error={errors.total} />
      <MoneyField label="Minimum due" value={values.minimum} onChange={set("minimum")} currency={cur} placeholder="0" error={errors.minimum} />
      <MoneyField
        label="Card EMIs included"
        value={values.emiIncluded}
        onChange={set("emiIncluded")}
        currency={cur}
        placeholder="0"
        hint={item.linkedEmis.length ? `${CARD_EMI_NOTE}. Filled from linked card EMIs.` : `${CARD_EMI_NOTE}.`}
        error={errors.emiIncluded}
      />
      <SwitchRow
        label="Record the difference as an expense"
        hint="If the bill is more than the purchases you've recorded up to the statement date, the gap is added as one expense on the card, dated the statement."
        value={recordDifference}
        onChange={setRecordDifference}
      />
      {recordDifference ? (
        <SelectField
          label="Category for the difference"
          value={values.differenceCategoryId}
          options={categories.map((c) => ({ value: c.id, label: c.name }))}
          onChange={set("differenceCategoryId")}
          error={errors.differenceCategoryId}
          searchPlaceholder="Search categories"
        />
      ) : null}
      <View style={styles.total} accessibilityLiveRegion="polite">
        <Text style={text.label}>Bill</Text>
        <Text style={styles.totalAmount}>{bill === null ? "—" : money(bill, cur)}</Text>
      </View>
      <Button
        label={busy ? "Saving…" : "Save statement"}
        fullWidth
        loading={busy}
        onPress={() =>
          void save(() =>
            enterStatement(getSupabase(), { ...values, cardId: card.id, differenceCategoryId: recordDifference ? values.differenceCategoryId : "", idempotencyKey: requestKey }).catch(failed),
          )
        }
      />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  total: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", padding: spacing[4], borderRadius: radius.control, backgroundColor: colors.canvas },
  totalAmount: { fontFamily: fontFamily.heading, fontSize: fontSize["2xl"], color: colors.ink, fontVariant: ["tabular-nums"] },
});
