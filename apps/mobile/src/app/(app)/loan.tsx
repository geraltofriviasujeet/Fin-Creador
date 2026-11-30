import { type DueItem, type LoanItem, fullDate, money } from "@fin-creador/api";
import { LOAN_TYPE_LABELS } from "@fin-creador/domain";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, ProgressBar, Tag } from "@/components/ds";
import { SectionProblem, SectionSkeleton, SectionUnavailable } from "@/components/plan/section-state";
import { Screen } from "@/components/screen";
import { param } from "@/lib/income-format";
import { findLoan, loanSheet, paySheet, useLoansView } from "@/lib/loans-data";
import { dueAmount, emisPaid, emisPaidText, loanBadgeTag, payableIds, ratePercent } from "@/lib/loans-text";
import { colors, dsText, fontFamily, fontSize, mobile, spacing } from "@/theme";

// One loan (Sprint 13c PR 4a), opened from Loans & dues: what it owes, the next EMI (Pay, Will pay
// later), the loan's facts, Edit, Archive, Link to card for a credit card EMI, and the schedule
// with Pay on the next or an overdue EMI and Edit or Void on a payment. The web's LoanDetail and
// Schedule (apps/web/components/loans/loans-view.tsx), same view and wording.
export default function LoanScreen() {
  const id = param(useLocalSearchParams<{ id?: string }>().id);
  const { state, refresh } = useLoansView();
  const [pulling, setPulling] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  const item = state.status === "ready" ? findLoan(state.data, id) : undefined;
  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={() => {
            setPulling(true);
            void refresh().finally(() => setPulling(false));
          }}
          tintColor={colors.ink}
        />
      }
    >
      <Stack.Screen options={{ title: item?.name ?? "Loan" }} />
      <View testID="loan-screen" style={styles.page}>
        {state.status === "loading" ? (
          <SectionSkeleton label="Loading the loan" />
        ) : state.status !== "ready" ? (
          <SectionUnavailable state={state} what="this loan" retry={() => void refresh()} />
        ) : !item ? (
          <Card>
            <Text style={dsText.body}>We couldn&apos;t find that loan. It may have been deleted on another device.</Text>
          </Card>
        ) : (
          <>
            <SectionProblem state={state} retry={() => void refresh()} />
            <Loan item={item} today={state.data.today} />
          </>
        )}
      </View>
    </Screen>
  );
}

function Loan({ item, today }: { item: LoanItem; today: string }) {
  const router = useRouter();
  const { loan, next } = item;
  const c = loan.currency;
  const archived = loan.archivedAt !== null;
  const tag = loanBadgeTag(item.badge);
  const paid = emisPaid(item);
  const left = item.items.filter((d) => d.status === "pending" && !d.notNeeded).length;
  const fact = (label: string, value: string, sub?: string) => (
    <View style={styles.fact}>
      <Text style={dsText.caption}>{label}</Text>
      <Text style={dsText.bodyStrong}>{value}</Text>
      {sub ? <Text style={dsText.caption}>{sub}</Text> : null}
    </View>
  );
  return (
    <>
      <Card>
        <View style={styles.titleRow}>
          <Text style={[dsText.caption, styles.flex]}>
            {loan.nickname ? `${loan.lender} · ` : ""}
            {item.typeLabel}
          </Text>
          <Tag label={archived ? "Archived" : tag.label} tone={archived ? "neutral" : tag.tone} />
        </View>
        <Text style={dsText.caption}>Owed now</Text>
        <Text style={styles.total}>{money(item.outstandingMinor, c)}</Text>
        {paid.total > 0 ? (
          <View style={styles.bar}>
            <ProgressBar value={paid.paid / paid.total} label={`${item.name}: ${emisPaidText(paid)}`} warnAt={null} />
            <Text style={dsText.caption}>
              {emisPaidText(paid)} · {money(item.progress.repaidMinor, c)} repaid
            </Text>
          </View>
        ) : null}
        {item.pendingCapitalisedMinor > 0 ? (
          <Text style={dsText.caption}>Interest added when EMIs start (estimate {money(item.pendingCapitalisedMinor, c)}).</Text>
        ) : null}
      </Card>

      {next && !archived ? (
        <Card>
          <Text style={dsText.caption}>Next · {next.label}</Text>
          <View style={styles.titleRow}>
            <Text style={[styles.amount, styles.flex]}>{money(dueAmount(next), c)}</Text>
            {next.dueDate < today ? <Tag label="Overdue" tone="danger" /> : null}
          </View>
          <Text style={dsText.caption}>Due {fullDate(next.dueDate)}</Text>
          {next.plannedOn ? (
            <Text style={dsText.caption}>
              Planned for {fullDate(next.plannedOn)}
              {next.plannedAccountName ? ` from ${next.plannedAccountName}` : ""}
            </Text>
          ) : null}
          {item.nextShortfall ? (
            <Text accessibilityRole="alert" style={styles.short}>
              {item.nextShortfall}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <View style={styles.flex}>
              <Button label="Pay EMI" fullWidth onPress={() => router.push(paySheet("pay", next.id))} accessibilityLabel={`Pay ${next.label} of ${item.name}`} />
            </View>
            <View style={styles.flex}>
              <Button
                label="Will pay later"
                variant="secondary"
                fullWidth
                onPress={() => router.push(paySheet("later", next.id))}
                accessibilityLabel={`Will pay ${next.label} of ${item.name} later`}
              />
            </View>
          </View>
        </Card>
      ) : null}

      <Card>
        <View style={styles.facts}>
          {fact(loan.loanType === "credit_card_emi" ? "Card issuer" : "Lender", loan.lender)}
          {fact("Type", loan.loanType === "other" ? `${LOAN_TYPE_LABELS.other}: ${item.typeLabel}` : item.typeLabel)}
          {fact("Rate", `${ratePercent(loan.rateBps)} ${loan.rateKind}`)}
          {fact("EMI", money(loan.emiMinor, c), loan.emiMinor !== loan.emiEstimateMinor ? `estimate ${money(loan.emiEstimateMinor, c)}` : undefined)}
          {fact("Amount taken", money(loan.disbursedMinor, c), `of ${money(loan.sanctionedMinor, c)} sanctioned`)}
          {fact("Tenure", `${loan.tenureMonths} months`, `${left} EMIs left`)}
          {fact("Tracking since", fullDate(loan.trackingStartedOn))}
        </View>
        {archived ? null : (
          <View style={styles.rowActions}>
            <Button label="Edit" variant="secondary" size="small" accessibilityLabel={`Edit ${item.name}`} onPress={() => router.push(loanSheet("edit", loan.id))} />
            {loan.loanType === "credit_card_emi" ? (
              <Button
                label={loan.cardId ? "Change card" : "Link to card"}
                variant="secondary"
                size="small"
                accessibilityLabel={`Link ${item.name} to a card`}
                onPress={() => router.push(loanSheet("link", loan.id))}
              />
            ) : null}
            <Button label="Archive" variant="secondary" size="small" accessibilityLabel={`Archive ${item.name}`} onPress={() => router.push(loanSheet("archive", loan.id))} />
          </View>
        )}
      </Card>

      <Schedule item={item} today={today} />
    </>
  );
}

const STATUS_TEXT: Record<DueItem["status"], string> = { pending: "Pending", paid: "Paid", before_tracking: "Before tracking" };

function Schedule({ item, today }: { item: LoanItem; today: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const c = item.loan.currency;
  const payable = payableIds(item, today);
  return (
    <View style={styles.schedule}>
      <Button
        label={open ? "Hide schedule" : `Show schedule (${item.items.length})`}
        variant="secondary"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
      />
      {open ? (
        <Card style={styles.list}>
          {item.items.map((d, i) => (
            <View key={d.id} style={[styles.dueRow, i > 0 && styles.divider]}>
              <View style={styles.titleRow}>
                <Text style={[dsText.bodyStrong, styles.flex]}>{d.label}</Text>
                <Text style={dsText.bodyStrong}>{d.notNeeded ? "—" : money(d.amountMinor, c)}</Text>
              </View>
              <Text style={dsText.caption}>
                Due {fullDate(d.dueDate)}
                {d.principalMinor !== null ? ` · Principal ${money(d.principalMinor, c)}` : ""}
                {d.interestMinor !== null ? ` · Interest ${money(d.interestMinor, c)}` : ""}
              </Text>
              <View style={styles.titleRow}>
                <View style={styles.flex}>
                  {d.notNeeded ? (
                    <Text style={dsText.caption}>Not needed</Text>
                  ) : d.status === "paid" ? (
                    <Tag label={d.payment ? `Paid ${fullDate(d.payment.paidOn)}` : "Paid"} />
                  ) : d.status === "pending" && d.dueDate < today ? (
                    <View style={styles.start}>
                      <Tag label="Overdue" tone="danger" />
                    </View>
                  ) : (
                    <Text style={dsText.caption}>{STATUS_TEXT[d.status]}</Text>
                  )}
                </View>
                {d.payment ? (
                  <>
                    <Button label="Edit" variant="secondary" size="small" accessibilityLabel={`Edit payment for ${d.label}`} onPress={() => router.push(paySheet("edit", d.id))} />
                    <Button label="Void" variant="secondary" size="small" accessibilityLabel={`Void payment for ${d.label}`} onPress={() => router.push(paySheet("void", d.id))} />
                  </>
                ) : null}
                {payable.has(d.id) ? (
                  <Button label="Pay" variant="secondary" size="small" accessibilityLabel={`Pay ${d.label}`} onPress={() => router.push(paySheet("pay", d.id))} />
                ) : null}
              </View>
            </View>
          ))}
        </Card>
      ) : null}
      {open ? <Text style={dsText.caption}>Amounts not yet paid are estimates from what you owe now; your lender&apos;s figures can differ slightly.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing[4] },
  flex: { flex: 1 },
  start: { alignSelf: "flex-start" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
  total: { fontFamily: fontFamily.heading, fontSize: fontSize["3xl"], color: mobile.colors.ink, fontVariant: ["tabular-nums"] },
  amount: { fontFamily: fontFamily.heading, fontSize: fontSize.xl, color: mobile.colors.ink, fontVariant: ["tabular-nums"] },
  bar: { gap: 4 },
  short: { ...dsText.caption, fontFamily: fontFamily.bodySemibold, color: mobile.colors.warning },
  actions: { flexDirection: "row", gap: spacing[3], marginTop: spacing[1] },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing[3] },
  fact: { width: "50%", paddingRight: spacing[2], gap: 2 },
  rowActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2], marginTop: spacing[2] },
  schedule: { gap: spacing[3] },
  list: { gap: 0, paddingVertical: spacing[1] },
  dueRow: { gap: 4, paddingVertical: spacing[3] },
  divider: { borderTopWidth: 1, borderTopColor: mobile.colors.line },
});
