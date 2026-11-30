import { type LoanItem, type LoansView, money, setLoanArchived } from "@fin-creador/api";
import { useFocusEffect, useRouter } from "expo-router";
import { FileUp, Plus } from "lucide-react-native";
import { useCallback, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card } from "@/components/ds";
import { OwedToYouSection } from "@/components/loans/money-lent";
import { BorrowedSection, CardDuesSection, StatutorySection } from "@/components/loans/dues";
import { LOAN_IMPORT_WEB_PATH, LoanCard, NOT_IN_TOTAL, OpenOnWebSheet } from "@/components/loans/parts";
import { PageHeader } from "@/components/page-header";
import { SectionProblem, SectionSkeleton, SectionUnavailable } from "@/components/plan/section-state";
import { Screen } from "@/components/screen";
import { useToast } from "@/components/toast";
import { NETWORK_ERROR } from "@/lib/income-store";
import { loanSheet, useLoansView } from "@/lib/loans-data";
import { getSupabase } from "@/lib/supabase";
import { explainFailure } from "@/lib/use-save";
import { colors, dsText, fontFamily, fontSize, mobile, spacing } from "@/theme";

// Loans & dues (Sprint 13c PR 4a), opened from Plan: every loan and credit card EMI with what it
// owes, its next EMI with Pay, and the EMIs paid bar; Add loan; loan statement import on the web;
// archived loans with Restore and Delete permanently. Same view as the web Loans & Liabilities
// page (buildLoansView), read on each visit, so a payment saved in a sheet shows on return. Money
// lent ("Owed to you", 13c PR 4b) and card dues, money borrowed, and tax and other dues (13c PR 5)
// below the loans; card statement PDF and loan statement import stay on the web.
export default function LoansScreen() {
  const { state, refresh } = useLoansView();
  const [pulling, setPulling] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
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
      <View testID="loans-screen" style={styles.page}>
        <PageHeader description="Your loans and what is due next. What you repay moves to the loan; interest and fees are expenses." />
        {state.status === "loading" ? (
          <SectionSkeleton label="Loading loans" />
        ) : state.status !== "ready" ? (
          <SectionUnavailable state={state} what="your loans" retry={() => void refresh()} />
        ) : (
          <>
            <SectionProblem state={state} retry={() => void refresh()} />
            <Loans view={state.data} refresh={refresh} />
          </>
        )}
      </View>
    </Screen>
  );
}

function Loans({ view, refresh }: { view: LoansView; refresh: () => Promise<void> }) {
  const router = useRouter();
  const toast = useToast();
  const [showArchived, setShowArchived] = useState(false);
  const [web, setWeb] = useState(false);
  const [busy, setBusy] = useState(false);

  async function restore(item: LoanItem) {
    if (busy) return;
    setBusy(true);
    try {
      const r = await explainFailure(await setLoanArchived(getSupabase(), { loanId: item.loan.id, archived: false }));
      if (r.status === "success") await refresh();
      toast.show(r.message);
    } catch {
      toast.show(NETWORK_ERROR);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card>
        <Text style={dsText.caption}>Loans owed</Text>
        <Text style={styles.total}>{money(view.totalOutstandingMinor, view.currency)}</Text>
        <Text style={dsText.caption}>{NOT_IN_TOTAL}</Text>
      </Card>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button label="Add loan" icon={Plus} fullWidth onPress={() => router.push(loanSheet("add"))} />
        </View>
        <View style={styles.flex}>
          <Button label="Import statement" variant="secondary" icon={FileUp} fullWidth onPress={() => setWeb(true)} />
        </View>
      </View>

      {view.loans.length === 0 ? (
        <Card>
          <Text style={dsText.bodyStrong}>No loans yet</Text>
          <Text style={dsText.caption}>
            Add a home, vehicle, personal, education or other loan, or a credit card EMI. We estimate the EMI and schedule, and remind you when an EMI is due.
          </Text>
        </Card>
      ) : (
        view.loans.map((item) => <LoanCard key={item.loan.id} item={item} today={view.today} />)
      )}

      {view.archived.length > 0 ? (
        <View style={styles.archived}>
          <Button
            label={showArchived ? "Hide archived" : `Show archived (${view.archived.length})`}
            variant="secondary"
            onPress={() => setShowArchived((s) => !s)}
          />
          {showArchived ? (
            <Card style={styles.list}>
              {view.archived.map((item, i) => (
                <View key={item.loan.id} style={[styles.archivedRow, i > 0 && styles.divider]}>
                  <Text style={dsText.bodyStrong}>{item.name}</Text>
                  <Text style={dsText.caption}>
                    {item.typeLabel} · owed {money(item.outstandingMinor, item.loan.currency)}
                    {item.hasPayments ? " · has payments, so it can't be deleted" : ""}
                  </Text>
                  <View style={styles.rowActions}>
                    <Button label="Restore" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Restore ${item.name}`} onPress={() => void restore(item)} />
                    {!item.hasPayments ? (
                      <Button
                        label="Delete permanently"
                        variant="secondary"
                        size="small"
                        accessibilityLabel={`Delete ${item.name} permanently`}
                        onPress={() => router.push(loanSheet("delete", item.loan.id))}
                      />
                    ) : null}
                  </View>
                </View>
              ))}
            </Card>
          ) : null}
        </View>
      ) : null}

      <CardDuesSection view={view} refresh={refresh} />
      <BorrowedSection view={view} refresh={refresh} />
      <StatutorySection view={view} refresh={refresh} />
      {view.lent ? <OwedToYouSection view={view.lent} today={view.today} /> : null}

      <OpenOnWebSheet
        visible={web}
        onClose={() => setWeb(false)}
        title="Import statement"
        heading="Loan statement import is on the web for now"
        body="Upload your lender's statement PDF on the FinCreador website to fill in a loan's figures. The loan then shows here."
        path={LOAN_IMPORT_WEB_PATH}
      />
    </>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing[4] },
  flex: { flex: 1 },
  start: { alignSelf: "flex-start" },
  total: { fontFamily: fontFamily.heading, fontSize: fontSize["3xl"], color: mobile.colors.ink, fontVariant: ["tabular-nums"] },
  actions: { flexDirection: "row", gap: spacing[3] },
  archived: { gap: spacing[3] },
  list: { gap: 0, paddingVertical: spacing[2] },
  archivedRow: { gap: 4, paddingVertical: spacing[3] },
  divider: { borderTopWidth: 1, borderTopColor: mobile.colors.line },
  rowActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2], marginTop: spacing[1] },
});
