import { type DepositItem, type HoldingGroup, type HoldingItem, type InvestmentsView, fullDate, money, planInvestments } from "@fin-creador/api";
import { type PortfolioTotals, formatPriceScaled, formatUnits } from "@fin-creador/domain";
import { FD_COMPOUNDING_OPTIONS } from "@fin-creador/schemas";
import { useRouter } from "expo-router";
import { ArrowDownRight, ArrowUpRight, Plus } from "lucide-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, SectionHeader, Tag } from "@/components/ds";
import { SectionProblem, SectionSkeleton, SectionUnavailable } from "@/components/plan/section-state";
import { depositSheet, holdingSheet } from "@/lib/investments-data";
import {
  CATEGORY_LABEL,
  KIND_LABEL,
  NOT_IN_TOTAL,
  daysLeftText,
  depositName,
  groupBadges,
  priceLabel,
  priceLine,
  pricesAsOfText,
  profitText,
  recordName,
  valueHeadline,
} from "@/lib/investments-text";
import { ratePercent } from "@/lib/loans-text";
import type { LoadedState } from "@/lib/use-loaded";
import { dsText, fontFamily, fontSize, mobile, spacing } from "@/theme";

// Investments on the phone (Sprint 13c PR 6, design-spec §5 "Plan"): the Plan section and the
// pieces of the Investments screen. Figures from the web page's view (buildInvestmentsView);
// prices at the last close with their date, never "live"; profit or loss in words and with a sign.

const COMPOUNDING_LABEL = Object.fromEntries(FD_COMPOUNDING_OPTIONS.map((o) => [o.value, o.label])) as Record<string, string>;

/** "▲ +₹5,000 (+14.29%)": green up, red down, and the word for screen readers. */
export function ProfitLine({ minor, bps, strong }: { minor: number; bps: number | null; strong?: boolean }) {
  const p = profitText(minor, bps);
  const Arrow = p.tone === "up" ? ArrowUpRight : p.tone === "down" ? ArrowDownRight : null;
  const color = p.tone === "up" ? mobile.colors.moneyIn : p.tone === "down" ? mobile.colors.danger : mobile.colors.ink;
  return (
    <View accessible accessibilityLabel={`${p.word}: ${p.text}`} style={styles.profit}>
      {Arrow ? <Arrow size={strong ? 18 : 14} color={color} /> : null}
      <Text style={[strong ? styles.profitStrong : styles.profitText, { color }]}>{p.text}</Text>
    </View>
  );
}

function Fact({ label, value, children }: { label: string; value?: string; children?: ReactNode }) {
  return (
    <View style={styles.fact}>
      <Text style={dsText.caption}>{label}</Text>
      {children ?? <Text style={styles.factValue}>{value}</Text>}
    </View>
  );
}

// ---- Plan section ------------------------------------------------------------------------

/** Plan → Investments: total value, profit or loss, and a line per type (the web Overview card). */
export function PlanInvestmentsSection({ state, retry }: { state: LoadedState<InvestmentsView>; retry: () => void }) {
  const router = useRouter();
  const ready = state.status === "ready" ? state.data : null;
  return (
    <View testID="plan-investments" style={styles.section}>
      <SectionHeader
        title="Investments"
        action={ready ? { label: "See all", onPress: () => router.push("/investments"), accessibilityLabel: "See all investments" } : undefined}
      />
      {state.status === "loading" ? (
        <SectionSkeleton label="Loading investments" />
      ) : state.status !== "ready" ? (
        <SectionUnavailable state={state} what="your investments" retry={retry} />
      ) : (
        <PlanInvestmentsCard view={state.data} problem={<SectionProblem state={state} retry={retry} />} />
      )}
    </View>
  );
}

function PlanInvestmentsCard({ view, problem }: { view: InvestmentsView; problem: ReactNode }) {
  const router = useRouter();
  const plan = planInvestments(view);
  if (plan.empty) {
    return (
      <Card>
        {problem}
        <Text style={dsText.bodyStrong}>Track your investments</Text>
        <Text style={dsText.caption}>Shares, mutual funds and ETFs at the last closing price, and fixed deposits valued today.</Text>
        <View style={styles.start}>
          <Button label="Add holding" variant="secondary" icon={Plus} onPress={() => router.push(holdingSheet("add"))} />
        </View>
      </Card>
    );
  }
  const { totals } = plan;
  return (
    <Card>
      {problem}
      <View style={styles.titleRow}>
        <Text style={dsText.caption}>Current value</Text>
        <Tag label={NOT_IN_TOTAL} />
      </View>
      <Text style={styles.total}>{valueHeadline(totals.valueMinor)}</Text>
      <ProfitLine minor={totals.profitMinor} bps={totals.profitBps} />
      <Text style={dsText.caption}>
        Invested {money(totals.investedMinor, "INR")}
        {plan.pricesAsOf ? ` · ${pricesAsOfText(plan.pricesAsOf)}` : ""}
        {plan.depositCount > 0 ? " · Deposits valued today" : ""}
      </Text>
      <View accessibilityLabel="By type" style={styles.lines}>
        {plan.categories.map((c) => (
          <View key={c.category} style={styles.line}>
            <Text style={dsText.body}>{CATEGORY_LABEL[c.category]}</Text>
            {c.count === 0 ? (
              <Text style={dsText.caption}>None</Text>
            ) : (
              <View style={styles.lineValue}>
                <Text style={styles.factValue}>{money(c.totals.valueMinor, "INR")}</Text>
                <ProfitLine minor={c.totals.profitMinor} bps={c.totals.profitBps} />
              </View>
            )}
          </View>
        ))}
      </View>
    </Card>
  );
}

// ---- Investments screen ------------------------------------------------------------------

/** Invested, current value (or worth today) and profit or loss for the tab. */
export function Summary({ totals, valueLabel = "Current value", profitLabel = "Profit or loss", note }: { totals: PortfolioTotals; valueLabel?: string; profitLabel?: string; note?: string }) {
  return (
    <Card accessibilityLabel="Summary">
      <Text style={dsText.caption}>{valueLabel}</Text>
      <Text style={styles.total}>{valueHeadline(totals.valueMinor)}</Text>
      <View style={styles.facts}>
        <Fact label="Invested" value={money(totals.investedMinor, "INR")} />
        <Fact label={profitLabel}>
          <ProfitLine minor={totals.profitMinor} bps={totals.profitBps} />
        </Fact>
      </View>
      {totals.unpricedCount > 0 ? <Text style={dsText.caption}>{`${totals.unpricedCount} without a price are left out of the value.`}</Text> : null}
      {note ? <Text style={dsText.caption}>{note}</Text> : null}
    </Card>
  );
}

/** One fund or share: units, average buy price, the last price with its date, value, profit or loss, and its records. */
export function GroupCard({ group, busy }: { group: HoldingGroup; busy: boolean }) {
  const router = useRouter();
  const { instrument } = group;
  const nav = instrument.source === "amfi";
  return (
    <Card>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={[dsText.bodyStrong, styles.shrink]}>
          {instrument.name}
        </Text>
        <Tag label={KIND_LABEL[instrument.kind]} />
      </View>
      <Text style={dsText.caption}>{priceLine(instrument, formatPriceScaled)}</Text>
      {groupBadges(group).length > 0 ? (
        <View style={styles.tags}>
          {groupBadges(group).map((b) => (
            <Tag key={b.label} label={b.label} tone={b.tone} />
          ))}
        </View>
      ) : null}
      <View style={styles.facts}>
        <Fact label="Value" value={group.figures.valueMinor === null ? "No price" : money(group.figures.valueMinor, "INR")} />
        <Fact label="Profit or loss">
          {group.figures.profitMinor === null ? <Text style={styles.factValue}>—</Text> : <ProfitLine minor={group.figures.profitMinor} bps={group.figures.profitBps} />}
        </Fact>
        <Fact label="Units" value={formatUnits(group.totalUnitsScaled)} />
        <Fact label={nav ? "Avg. NAV" : "Avg. buy price"} value={formatPriceScaled(group.averageBuyPriceScaled)} />
        <Fact label="Invested" value={money(group.figures.investedMinor, "INR")} />
        <Fact label={nav ? "Latest NAV" : "Last price"} value={`${formatPriceScaled(instrument.lastPriceScaled)}`} />
      </View>
      <View accessibilityLabel={`Records of ${instrument.name}`} style={styles.records}>
        {group.records.map((r, i) => (
          <RecordRow key={r.id} item={r} first={i === 0} busy={busy} onEdit={() => router.push(holdingSheet("edit", { id: r.id }))} onArchive={() => router.push(holdingSheet("archive", { id: r.id }))} />
        ))}
      </View>
    </Card>
  );
}

function RecordRow({ item, first, busy, onEdit, onArchive }: { item: HoldingItem; first: boolean; busy: boolean; onEdit: () => void; onArchive: () => void }) {
  const name = recordName(item);
  return (
    <View style={[styles.record, !first && styles.divider]}>
      <Text style={dsText.body}>{name}</Text>
      <Text style={dsText.caption}>
        at {formatPriceScaled(item.buyPriceScaled)} · invested {money(item.figures.investedMinor, "INR")}
      </Text>
      {item.identifierChanged ? <Tag label="Identifier changed, check your units" tone="danger" /> : null}
      <View style={styles.actions}>
        <Button label="Edit" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Edit ${item.instrument.name}, ${name}`} onPress={onEdit} />
        <Button label="Archive" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Archive ${item.instrument.name}, ${name}`} onPress={onArchive} />
      </View>
    </View>
  );
}

/** One fixed deposit: principal, rate, dates, maturity value, worth today and days left. */
export function DepositCard({ deposit: d, busy }: { deposit: DepositItem; busy: boolean }) {
  const router = useRouter();
  const name = depositName(d);
  return (
    <Card>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={[dsText.bodyStrong, styles.shrink]}>
          {d.label ?? d.bank}
        </Text>
        {d.figures.matured ? <Tag label="Matured" tone="positive" /> : <Tag label={daysLeftText(d)} />}
      </View>
      {d.label ? <Text style={dsText.caption}>{d.bank}</Text> : null}
      <Text style={dsText.caption}>{`Matures ${fullDate(d.maturityDate)} · ${money(d.figures.maturityValueMinor, "INR")} at maturity`}</Text>
      <View style={styles.facts}>
        <Fact label="Worth today" value={money(d.figures.accruedValueMinor, "INR")} />
        <Fact label="Interest so far">
          <ProfitLine minor={d.figures.accruedInterestMinor} bps={null} />
        </Fact>
        <Fact label="Principal" value={money(d.principalMinor, "INR")} />
        <Fact label="Rate" value={`${ratePercent(d.rateBps)} a year`} />
        <Fact label="Start" value={fullDate(d.startDate)} />
        <Fact label="Interest added" value={COMPOUNDING_LABEL[d.compounding] ?? d.compounding} />
      </View>
      <View style={styles.actions}>
        <Button label="Edit" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Edit fixed deposit ${name}`} onPress={() => router.push(depositSheet("edit", d.id))} />
        <Button label="Archive" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Archive fixed deposit ${name}`} onPress={() => router.push(depositSheet("archive", d.id))} />
      </View>
    </Card>
  );
}

/** An archived holding record: Restore, or Delete permanently (confirm sheet). */
export function ArchivedHoldingRow({ item, first, busy, onRestore }: { item: HoldingItem; first: boolean; busy: boolean; onRestore: () => void }) {
  const router = useRouter();
  const name = `${item.instrument.name}, ${recordName(item)}`;
  return (
    <View style={[styles.record, !first && styles.divider]}>
      <View style={styles.titleRow}>
        <Text style={[dsText.bodyStrong, styles.shrink]}>{item.instrument.name}</Text>
        <Tag label={KIND_LABEL[item.instrument.kind]} />
      </View>
      <Text style={dsText.caption}>
        {recordName(item)} at {formatPriceScaled(item.buyPriceScaled)} · {priceLabel(item.instrument.source)} {fullDate(item.instrument.priceDate)}
      </Text>
      <View style={styles.actions}>
        <Button label="Restore" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Restore ${name}`} onPress={onRestore} />
        <Button label="Delete permanently" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Delete ${name} permanently`} onPress={() => router.push(holdingSheet("delete", { id: item.id }))} />
      </View>
    </View>
  );
}

/** An archived fixed deposit: Restore, or Delete permanently (confirm sheet). */
export function ArchivedDepositRow({ deposit: d, first, busy, onRestore }: { deposit: DepositItem; first: boolean; busy: boolean; onRestore: () => void }) {
  const router = useRouter();
  const name = depositName(d);
  return (
    <View style={[styles.record, !first && styles.divider]}>
      <View style={styles.titleRow}>
        <Text style={[dsText.bodyStrong, styles.shrink]}>{d.label ?? d.bank}</Text>
        <Tag label="Fixed deposit" />
      </View>
      <Text style={dsText.caption}>
        {d.label ? `${d.bank} · ` : ""}
        {money(d.principalMinor, "INR")} from {fullDate(d.startDate)} to {fullDate(d.maturityDate)}
      </Text>
      <View style={styles.actions}>
        <Button label="Restore" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Restore fixed deposit ${name}`} onPress={onRestore} />
        <Button label="Delete permanently" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Delete fixed deposit ${name} permanently`} onPress={() => router.push(depositSheet("delete", d.id))} />
      </View>
    </View>
  );
}

const tabular = { fontVariant: ["tabular-nums" as const] };

const styles = StyleSheet.create({
  section: { gap: spacing[2] },
  start: { alignSelf: "flex-start" },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: spacing[2], rowGap: 4 },
  shrink: { flexShrink: 1 },
  total: { fontFamily: fontFamily.heading, fontSize: fontSize["3xl"], lineHeight: 31, color: mobile.colors.ink, ...tabular },
  profit: { flexDirection: "row", alignItems: "center", gap: 2, flexWrap: "wrap" },
  profitText: { fontFamily: fontFamily.bodySemibold, fontSize: mobile.type.caption.size, lineHeight: mobile.type.caption.lineHeight, ...tabular },
  profitStrong: { fontFamily: fontFamily.bodySemibold, fontSize: fontSize.base, lineHeight: 20, ...tabular },
  lines: { borderTopWidth: 1, borderTopColor: mobile.colors.line, paddingTop: spacing[2], gap: spacing[2] },
  line: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[2], minHeight: 28 },
  lineValue: { alignItems: "flex-end", gap: 2, flexShrink: 1 },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing[3] },
  fact: { width: "50%", gap: 2, paddingRight: spacing[2] },
  factValue: { fontFamily: fontFamily.bodySemibold, fontSize: fontSize.sm, lineHeight: 18, color: mobile.colors.ink, ...tabular },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  records: { backgroundColor: mobile.colors.canvas, borderRadius: mobile.radius.tileSm, paddingHorizontal: spacing[3] },
  record: { gap: 4, paddingVertical: spacing[3] },
  divider: { borderTopWidth: 1, borderTopColor: mobile.colors.line },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2], marginTop: 4 },
});
