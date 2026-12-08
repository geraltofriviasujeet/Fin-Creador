import {
  type DepositItem,
  type HoldingGroup,
  type HoldingItem,
  type InvestmentsView,
  type SaleItem,
  type SipItem,
  type WriteResult,
  fullDate,
  money,
  setSipPaused,
  sipDayText,
  sipStatusLabel,
  undoSipSkip,
} from "@fin-creador/api";
import { type PortfolioTotals, formatPriceScaled, formatUnits } from "@fin-creador/domain";
import { FD_COMPOUNDING_OPTIONS } from "@fin-creador/schemas";
import { useRouter } from "expo-router";
import { ArrowDownRight, ArrowUpRight, Plus, TrendingUp } from "lucide-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, ListRow, Tag } from "@/components/ds";
import { depositSheet, holdingSheet, recordSipSheet, sellSheet, sipSheet } from "@/lib/investments-data";
import { getSupabase } from "@/lib/supabase";
import {
  KIND_LABEL,
  daysLeftText,
  depositName,
  groupBadges,
  priceLabel,
  priceLine,
  profitText,
  recordName,
  valueHeadline,
} from "@/lib/investments-text";
import { ratePercent } from "@/lib/loans-text";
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

// ---- Investments screen ------------------------------------------------------------------

/** Invested, current value (or worth today) and profit or loss for the tab. */
export function Summary({
  totals,
  valueLabel = "Current value",
  profitLabel = "Profit or loss",
  note,
  realisedMinor = null,
}: {
  totals: PortfolioTotals;
  valueLabel?: string;
  profitLabel?: string;
  note?: string;
  /** Realised gain or loss on sales (14.8b); shown once something was sold. */
  realisedMinor?: number | null;
}) {
  return (
    <Card accessibilityLabel="Summary">
      <Text style={dsText.caption}>{valueLabel}</Text>
      <Text style={styles.total}>{valueHeadline(totals.valueMinor)}</Text>
      <View style={styles.facts}>
        <Fact label="Invested" value={money(totals.investedMinor, "INR")} />
        <Fact label={profitLabel}>
          <ProfitLine minor={totals.profitMinor} bps={totals.profitBps} />
        </Fact>
        {realisedMinor !== null ? (
          <Fact label="Realised on sales">
            <ProfitLine minor={realisedMinor} bps={null} />
          </Fact>
        ) : null}
      </View>
      {totals.unpricedCount > 0 ? <Text style={dsText.caption}>{`${totals.unpricedCount} without a price are left out of the value.`}</Text> : null}
      {note ? <Text style={dsText.caption}>{note}</Text> : null}
    </Card>
  );
}

/** One fund or share: units, average buy price, the last price with its date, value, profit or loss, and its records. */
export function GroupCard({ group, today, busy, quick }: { group: HoldingGroup; today: string; busy: boolean; quick: (write: () => Promise<WriteResult>) => void }) {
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
        {group.sales.length > 0 ? (
          <Fact label="Realised">
            <ProfitLine minor={group.realisedMinor} bps={null} />
          </Fact>
        ) : null}
      </View>
      <View style={styles.actions}>
        <Button
          label="Add more"
          variant="secondary"
          size="small"
          icon={Plus}
          disabled={busy}
          accessibilityLabel={`Add more ${instrument.name}`}
          onPress={() => router.push(holdingSheet("more", { instrumentId: instrument.id }))}
        />
        {group.totalUnitsScaled > 0 ? (
          <Button
            label="Sell"
            variant="secondary"
            size="small"
            disabled={busy}
            accessibilityLabel={`Sell ${instrument.name}`}
            onPress={() => router.push(sellSheet("sell", { instrumentId: instrument.id }))}
          />
        ) : (
          <Tag label="All sold" />
        )}
        {instrument.kind === "fund" && group.sips.length === 0 ? (
          <Button
            label="Set up SIP"
            variant="secondary"
            size="small"
            disabled={busy}
            accessibilityLabel={`Set up SIP on ${instrument.name}`}
            onPress={() => router.push(sipSheet("setup", { instrumentId: instrument.id }))}
          />
        ) : null}
      </View>
      {group.sips.map((sip) => (
        <SipBlock key={sip.id} sip={sip} fundName={instrument.name} today={today} busy={busy} quick={quick} />
      ))}
      <Text style={dsText.caption}>{group.records.length === 1 ? "Purchase" : `Purchases (${group.records.length})`}</Text>
      <View accessibilityLabel={`Purchases of ${instrument.name}`} style={styles.records}>
        {group.records.map((r, i) => (
          <RecordRow
            key={r.id}
            item={r}
            first={i === 0}
            busy={busy}
            onEdit={() => router.push(holdingSheet("edit", { id: r.id }))}
            onArchive={() => router.push(holdingSheet("archive", { id: r.id }))}
            onDelete={() => router.push(holdingSheet("delete", { id: r.id }))}
          />
        ))}
      </View>
      {group.sales.length > 0 ? (
        <>
          <Text style={dsText.caption}>{group.sales.length === 1 ? "Sale" : `Sales (${group.sales.length})`}</Text>
          <View accessibilityLabel={`Sales of ${instrument.name}`} style={styles.records}>
            {group.sales.map((x, i) => (
              <SaleRow key={x.id} group={group} sale={x} first={i === 0} busy={busy} />
            ))}
          </View>
        </>
      ) : null}
    </Card>
  );
}

/**
 * An SIP (14.8c): amount, day and account; each due instalment with "Record this SIP" and Skip;
 * Edit, Pause or Resume, Stop, and Undo for the latest skip.
 */
export function SipBlock({
  sip,
  fundName,
  today,
  busy,
  quick,
  showFund = false,
}: {
  sip: SipItem;
  fundName: string;
  today: string;
  busy: boolean;
  quick: (write: () => Promise<WriteResult>) => void;
  showFund?: boolean;
}) {
  const router = useRouter();
  const paused = sip.status === "paused";
  const stopped = sip.status === "ended";
  const label = sipStatusLabel(sip);
  const details = [
    sipDayText(sip.dayOfMonth),
    sip.accountId ? "paid from an account" : "not taken from an account",
    sip.endDate ? `until ${fullDate(sip.endDate)}` : "",
    sip.next ? `next ${fullDate(sip.next)}` : "",
  ].filter(Boolean);
  return (
    <View style={styles.records}>
      <View style={styles.record}>
        <View style={styles.titleRow}>
          <Text style={[dsText.bodyStrong, styles.shrink]}>{`${showFund ? `${fundName}: ` : ""}SIP ${money(sip.amountMinor, "INR")} a month`}</Text>
          <Tag label={label} tone={SIP_TAG_TONE[label]} />
        </View>
        <Text style={dsText.caption}>{details.join(" · ")}</Text>
        {paused ? <Text style={dsText.caption}>Nothing is due while paused. Resuming skips the instalments that fell while it was paused.</Text> : null}
        {stopped ? null : (
        <View style={styles.actions}>
          <Button label="Edit" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Edit SIP on ${fundName}`} onPress={() => router.push(sipSheet("edit", { sipId: sip.id }))} />
          <Button
            label={paused ? "Resume" : "Pause"}
            variant="secondary"
            size="small"
            disabled={busy}
            accessibilityLabel={`${paused ? "Resume" : "Pause"} SIP on ${fundName}`}
            onPress={() => quick(() => setSipPaused(getSupabase(), { sipId: sip.id, paused: !paused }))}
          />
          <Button label="Stop" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Stop SIP on ${fundName}`} onPress={() => router.push(sipSheet("stop", { sipId: sip.id }))} />
        </View>
        )}
      </View>
      {sip.due.map((date) => (
        <View key={date} style={[styles.record, styles.divider]}>
          <View style={styles.titleRow}>
            <Text style={dsText.body}>{`SIP due ${fullDate(date)}`}</Text>
            {date < today ? <Tag label="Overdue" tone="warning" /> : null}
          </View>
          <View style={styles.actions}>
            <Button
              label="Record this SIP"
              size="small"
              disabled={busy}
              accessibilityLabel={`Record SIP of ${fullDate(date)} on ${fundName}`}
              onPress={() => router.push(recordSipSheet(sip.id, date))}
            />
            <Button label="Skip" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Skip SIP of ${fullDate(date)} on ${fundName}`} onPress={() => router.push(sipSheet("skip", { sipId: sip.id, date }))} />
          </View>
        </View>
      ))}
      {sip.lastSkip ? (
        <View style={[styles.record, styles.divider]}>
          <Text style={dsText.caption}>{`Skipped ${fullDate(sip.lastSkip.occurrenceDate)}${sip.lastSkip.reason ? ` (${sip.lastSkip.reason})` : ""}`}</Text>
          <View style={styles.actions}>
            <Button
              label="Undo skip"
              variant="secondary"
              size="small"
              disabled={busy}
              accessibilityLabel={`Undo skip of ${fullDate(sip.lastSkip.occurrenceDate)} on ${fundName}`}
              onPress={() => quick(() => undoSipSkip(getSupabase(), { skipId: sip.lastSkip!.id }))}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const SIP_TAG_TONE = { "SIP due": "warning", Active: "positive", Paused: "neutral", Stopped: "neutral" } as const;

/** The SIPs tab (14.8c): the summary card, then one row per SIP; a row opens its details. */
export function SipsTab({ view }: { view: InvestmentsView }) {
  const router = useRouter();
  const t = view.sipTotals;
  return (
    <>
      <Card>
        <View style={styles.facts}>
          <Fact label="Active SIPs" value={String(t.activeCount)} />
          <Fact label="Every month" value={money(t.monthlyMinor, "INR")} />
          <Fact label="Invested through SIPs" value={money(t.investedMinor, "INR")} />
          <Fact label="Current value" value={money(t.valueMinor, "INR")} />
        </View>
        <Text style={dsText.caption}>
          Value counts only the units bought through your SIPs, at the latest NAV; a sale takes from them in proportion.
        </Text>
      </Card>
      <Card style={styles.list}>
        {view.sips.map((sip) => (
          <ListRow
            key={sip.id}
            icon={TrendingUp}
            tint="mint"
            title={sip.instrument.name}
            subtitle={`${money(sip.amountMinor, "INR")} · ${sipDayText(sip.dayOfMonth)}${
              sip.due.length > 0 ? ` · due ${fullDate(sip.due[0]!)}` : sip.next ? ` · next ${fullDate(sip.next)}` : ""
            } · invested ${money(sip.investedMinor, "INR")} · current value ${sip.valueMinor === null ? "no price" : money(sip.valueMinor, "INR")}`}
            tag={sip.label}
            tagTone={SIP_TAG_TONE[sip.label]}
            onPress={() => router.push(sipSheet("details", { sipId: sip.id }))}
          />
        ))}
      </Card>
    </>
  );
}

/** An SIP's instalments, newest first: recorded (amount, units, NAV) or skipped. */
export function SipHistory({ sip }: { sip: InvestmentsView["sips"][number] }) {
  return (
    <View accessibilityLabel={`Instalments of ${sip.instrument.name}`} style={styles.section}>
      <Text style={dsText.caption}>Instalments</Text>
      {sip.history.length === 0 ? (
        <Text style={dsText.body}>None recorded or skipped yet.</Text>
      ) : (
        <View style={styles.records}>
          {sip.history.map((h, i) => (
            <View key={h.kind === "recorded" ? h.holdingId : h.skipId} style={[styles.record, i > 0 && styles.divider]}>
              <Text style={dsText.bodyStrong}>{fullDate(h.date)}</Text>
              <Text style={dsText.caption}>
                {h.kind === "recorded"
                  ? `${money(h.amountMinor, "INR")} · ${formatUnits(h.unitsScaled)} units at ${formatPriceScaled(h.buyPriceScaled)}${h.archived ? " · archived" : ""}`
                  : `Skipped${h.reason ? ` (${h.reason})` : ""}`}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function SaleRow({ group, sale, first, busy }: { group: HoldingGroup; sale: SaleItem; first: boolean; busy: boolean }) {
  const router = useRouter();
  const name = `${formatUnits(sale.unitsScaled)} units sold ${fullDate(sale.soldOn)}`;
  return (
    <View style={[styles.record, !first && styles.divider]}>
      <Text style={dsText.body}>{name}</Text>
      <Text style={dsText.caption}>
        {`at ${formatPriceScaled(sale.priceScaled)} · ${money(sale.amountMinor, "INR")} · ${sale.accountId ? "added to an account" : "not added to an account"}`}
      </Text>
      <View style={styles.actions}>
        <Button label="Edit" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Edit ${group.instrument.name}, ${name}`} onPress={() => router.push(sellSheet("edit", { saleId: sale.id }))} />
        <Button label="Delete" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Delete ${group.instrument.name}, ${name}`} onPress={() => router.push(sellSheet("delete", { saleId: sale.id }))} />
      </View>
    </View>
  );
}

function RecordRow({
  item,
  first,
  busy,
  onEdit,
  onArchive,
  onDelete,
}: {
  item: HoldingItem;
  first: boolean;
  busy: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const name = recordName(item);
  return (
    <View style={[styles.record, !first && styles.divider]}>
      <Text style={dsText.body}>{name}</Text>
      <Text style={dsText.caption}>
        at {formatPriceScaled(item.buyPriceScaled)} · invested {money(item.figures.investedMinor, "INR")}
        {item.sipDate ? ` · SIP of ${fullDate(item.sipDate)}` : ""}
        {item.accountId ? " · paid from an account" : " · bought earlier"}
      </Text>
      {item.identifierChanged ? <Tag label="Identifier changed, check your units" tone="danger" /> : null}
      <View style={styles.actions}>
        <Button label="Edit" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Edit ${item.instrument.name}, ${name}`} onPress={onEdit} />
        <Button label="Archive" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Archive ${item.instrument.name}, ${name}`} onPress={onArchive} />
        <Button label="Delete" variant="secondary" size="small" disabled={busy} accessibilityLabel={`Delete ${item.instrument.name}, ${name}`} onPress={onDelete} />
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
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: spacing[2], rowGap: 4 },
  shrink: { flexShrink: 1 },
  total: { fontFamily: fontFamily.heading, fontSize: fontSize["3xl"], lineHeight: 31, color: mobile.colors.ink, ...tabular },
  profit: { flexDirection: "row", alignItems: "center", gap: 2, flexWrap: "wrap" },
  profitText: { fontFamily: fontFamily.bodySemibold, fontSize: mobile.type.caption.size, lineHeight: mobile.type.caption.lineHeight, ...tabular },
  profitStrong: { fontFamily: fontFamily.bodySemibold, fontSize: fontSize.base, lineHeight: 20, ...tabular },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing[3] },
  fact: { width: "50%", gap: 2, paddingRight: spacing[2] },
  factValue: { fontFamily: fontFamily.bodySemibold, fontSize: fontSize.sm, lineHeight: 18, color: mobile.colors.ink, ...tabular },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  records: { backgroundColor: mobile.colors.canvas, borderRadius: mobile.radius.tileSm, paddingHorizontal: spacing[3] },
  record: { gap: 4, paddingVertical: spacing[3] },
  divider: { borderTopWidth: 1, borderTopColor: mobile.colors.line },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2], marginTop: 4 },
  list: { gap: 0, paddingVertical: spacing[1] },
  section: { gap: spacing[2] },
});
