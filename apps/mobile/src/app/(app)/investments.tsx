import { type InvestmentsView, setFixedDepositArchived, setHoldingArchived } from "@fin-creador/api";
import { useFocusEffect, useRouter } from "expo-router";
import { Plus } from "lucide-react-native";
import { useCallback, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, SegmentedControl } from "@/components/ds";
import { ArchivedDepositRow, ArchivedHoldingRow, DepositCard, GroupCard, SipBlock, Summary } from "@/components/investments/parts";
import { PageHeader } from "@/components/page-header";
import { SectionProblem, SectionSkeleton, SectionUnavailable } from "@/components/plan/section-state";
import { Screen } from "@/components/screen";
import { useToast } from "@/components/toast";
import { NETWORK_ERROR } from "@/lib/income-store";
import { depositSheet, holdingSheet, useInvestmentsView } from "@/lib/investments-data";
import { CATEGORY_LABEL, FD_NOTE, INVESTMENT_TABS, type InvestmentTab, NOT_IN_TOTAL, PRICES_NOTE, TAB_TEXT, archivedFor, holdingSections, pricesAsOfText } from "@/lib/investments-text";
import { getSupabase } from "@/lib/supabase";
import { explainFailure } from "@/lib/use-save";
import { colors, dsText, spacing } from "@/theme";

// Investments (Sprint 13c PR 6), opened from Plan and the avatar menu: the web Investments page on
// the phone. All / Shares / MFs / ETFs / FDs; holdings grouped by type, each with its price and
// that price's date (never "live"); fixed deposits with maturity; archived records with Restore
// and Delete permanently. Same view as the web (buildInvestmentsView), read on each visit, so a
// change made in a sheet shows on return. A tracker: nothing here touches accounts.
export default function InvestmentsScreen() {
  const { state, refresh } = useInvestmentsView();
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
      <View testID="investments-screen" style={styles.page}>
        <PageHeader description={`Shares, mutual funds and ETFs at the last closing price, and fixed deposits valued today. ${NOT_IN_TOTAL}.`} />
        {state.status === "loading" ? (
          <SectionSkeleton label="Loading investments" />
        ) : state.status !== "ready" ? (
          <SectionUnavailable state={state} what="your investments" retry={() => void refresh()} />
        ) : (
          <>
            <SectionProblem state={state} retry={() => void refresh()} />
            <Investments view={state.data} refresh={refresh} />
          </>
        )}
      </View>
    </Screen>
  );
}

function Investments({ view, refresh }: { view: InvestmentsView; refresh: () => Promise<void> }) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<InvestmentTab>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const text = TAB_TEXT[tab];
  const sections = holdingSections(view, tab);
  const deposits = tab === "all" || tab === "fds" ? view.deposits : [];
  const archived = archivedFor(view, tab);
  const archivedCount = archived.holdings.length + archived.deposits.length;
  const category = tab === "all" ? null : view.categories.find((c) => c.category === tab)!;
  const empty = sections.length === 0 && deposits.length === 0;
  // SIPs (14.8c) whose fund has no purchase left: still due, listed on their own.
  const orphanSips = view.sips.filter((s) => !view.groups.some((g) => g.instrument.id === s.instrumentId));

  async function restore(write: () => Promise<Parameters<typeof explainFailure>[0]>) {
    if (busy) return;
    setBusy(true);
    try {
      const r = await explainFailure(await write());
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
      <SegmentedControl label="Investment types" options={INVESTMENT_TABS} value={tab} onChange={setTab} />
      {empty ? null : (
        <Summary
          totals={category ? category.totals : view.totals}
          valueLabel={tab === "fds" ? "Worth today" : "Current value"}
          profitLabel={tab === "fds" ? "Interest so far" : "Profit or loss"}
          realisedMinor={tab !== "fds" && view.hasSales ? (category ? category.realisedMinor : view.realisedMinor) : null}
          note={tab === "fds" ? `Values as of today. ${FD_NOTE}` : [pricesAsOfText(view.pricesAsOf), tab === "all" && view.deposits.length > 0 ? "Deposits valued today" : ""].filter(Boolean).join(" · ")}
        />
      )}
      <Button
        label={text.add}
        icon={Plus}
        fullWidth
        onPress={() => router.push(tab === "fds" ? depositSheet("add") : holdingSheet("add", { kind: text.kind }))}
      />
      {tab === "all" ? <Button label="Add fixed deposit" variant="secondary" icon={Plus} fullWidth onPress={() => router.push(depositSheet("add"))} /> : null}
      {empty ? (
        <Card>
          <Text style={dsText.bodyStrong}>{text.empty}</Text>
          <Text style={dsText.caption}>{text.hint}</Text>
        </Card>
      ) : null}
      {sections.map((s) => (
        <View key={s.category} style={styles.section}>
          <Text accessibilityRole="header" style={dsText.cardTitle}>
            {`${CATEGORY_LABEL[s.category]} (${s.groups.length})`}
          </Text>
          {s.groups.map((g) => (
            <GroupCard key={g.instrument.id} group={g} today={view.today} busy={busy} quick={(write) => void restore(write)} />
          ))}
        </View>
      ))}
      {(tab === "all" || tab === "funds") && orphanSips.length > 0 ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={dsText.cardTitle}>
            Other SIPs
          </Text>
          <Card>
            {orphanSips.map((sip) => (
              <SipBlock key={sip.id} sip={sip} fundName={sip.instrument.name} today={view.today} busy={busy} quick={(write) => void restore(write)} showFund />
            ))}
          </Card>
        </View>
      ) : null}
      {deposits.length > 0 ? (
        <View style={styles.section}>
          <Text accessibilityRole="header" style={dsText.cardTitle}>
            {`${CATEGORY_LABEL.fds} (${deposits.length})`}
          </Text>
          {deposits.map((d) => (
            <DepositCard key={d.id} deposit={d} busy={busy} />
          ))}
        </View>
      ) : null}
      {!empty && tab !== "fds" ? <Text style={dsText.caption}>{PRICES_NOTE}</Text> : null}
      {archivedCount > 0 ? (
        <View style={styles.section}>
          <Button label={showArchived ? "Hide archived" : `Show archived (${archivedCount})`} variant="secondary" onPress={() => setShowArchived((s) => !s)} />
          {showArchived ? (
            <Card style={styles.list}>
              {archived.holdings.map((item, i) => (
                <ArchivedHoldingRow
                  key={item.id}
                  item={item}
                  first={i === 0}
                  busy={busy}
                  onRestore={() => void restore(() => setHoldingArchived(getSupabase(), { holdingId: item.id, archived: false }))}
                />
              ))}
              {archived.deposits.map((d, i) => (
                <ArchivedDepositRow
                  key={d.id}
                  deposit={d}
                  first={i === 0 && archived.holdings.length === 0}
                  busy={busy}
                  onRestore={() => void restore(() => setFixedDepositArchived(getSupabase(), { depositId: d.id, archived: false }))}
                />
              ))}
            </Card>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing[4] },
  section: { gap: spacing[3] },
  list: { gap: 0, paddingVertical: spacing[1] },
});
