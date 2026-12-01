import { type Lending, type LendingsData, fullDate, money } from "@fin-creador/api";
import { useRouter } from "expo-router";
import { ChevronDown, ChevronUp, Plus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, SectionHeader, Tag } from "@/components/ds";
import { lentFromLine, lentTag, OWED_NOTE, receiptLine, removeBlockedText, writtenOffLine } from "@/lib/lent-text";
import { lentSheet } from "@/lib/loans-data";
import { dsText, fontFamily, fontSize, mobile, spacing } from "@/theme";

// "Money lent · Owed to you" on Loans & liabilities (13c PR 4b): the web's "Money lent · Owed to you" box
// (apps/web/components/lending/money-lent.tsx) with the same figures (packages/api lending,
// lending_progress) and wording. Open lendings first, by return date; settled and written-off
// ones behind "Show". Each opens its details: money received (Edit, Remove), "Won't get it
// back", Edit and Remove. Lent money is not in Total available; net worth counts it.

export function OwedToYouSection({ view, today }: { view: LendingsData; today: string }) {
  const router = useRouter();
  const [showClosed, setShowClosed] = useState(false);
  const open = view.lendings.filter((l) => l.status === "open");
  const closed = view.lendings.filter((l) => l.status !== "open");
  return (
    <View testID="owed-to-you" style={styles.section}>
      <SectionHeader title="Money lent · Owed to you" />
      <Card>
        <Text style={dsText.caption}>Money lent</Text>
        <Text style={styles.total}>{money(view.owedToYouMinor, view.currency)}</Text>
        <Text style={dsText.caption}>{OWED_NOTE}</Text>
        <View style={styles.start}>
          <Button label="Lend money" variant="secondary" icon={Plus} onPress={() => router.push(lentSheet("lend"))} />
        </View>
      </Card>
      {open.length === 0 ? (
        <Card>
          <Text style={dsText.bodyStrong}>{closed.length > 0 ? "Nothing owed to you right now" : "No money lent yet"}</Text>
          <Text style={dsText.caption}>
            Lent money to a friend or family member? Record it here. It comes out of your account without counting as spending, and we remind you when it&apos;s due back.
          </Text>
        </Card>
      ) : (
        open.map((l) => <LendingCard key={l.id} lending={l} today={today} />)
      )}
      {closed.length > 0 ? (
        <>
          <View style={styles.start}>
            <Button
              label={`${showClosed ? "Hide" : "Show"} settled and written off (${closed.length})`}
              variant="secondary"
              size="small"
              onPress={() => setShowClosed((s) => !s)}
            />
          </View>
          {showClosed ? closed.map((l) => <LendingCard key={l.id} lending={l} today={today} />) : null}
        </>
      ) : null}
    </View>
  );
}

function LendingCard({ lending: l, today }: { lending: Lending; today: string }) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const tag = lentTag(l, today);
  const c = l.currency;
  const overdue = tag?.label === "Overdue";
  const Chevron = expanded ? ChevronUp : ChevronDown;
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={[l.person, tag?.label, `still owed ${money(l.owedMinor, c)}`].filter(Boolean).join(", ")}
        accessibilityHint={expanded ? "Hides the details" : "Shows money received, Edit and Remove"}
        onPress={() => setExpanded((e) => !e)}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}
      >
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <Text style={[dsText.cardTitle, styles.shrink]} numberOfLines={2}>
              {l.person}
            </Text>
            {tag ? <Tag label={tag.label} tone={tag.tone} /> : null}
          </View>
          <Text style={dsText.caption} numberOfLines={2}>
            {l.note ?? `From ${l.fromAccountName}`}
          </Text>
        </View>
        <Chevron size={18} color={mobile.colors.mutedSubtle} />
      </Pressable>
      <View style={styles.figures}>
        <Figure label="Lent" value={money(l.lentMinor, c)} sub={fullDate(l.lentOn)} />
        <Figure label="Expected back" value={l.expectedOn ? fullDate(l.expectedOn) : "No date"} danger={overdue} />
      </View>
      <View style={styles.figures}>
        <Figure label="Received" value={money(l.receivedMinor, c)} sub={l.writtenOffMinor > 0 ? `${money(l.writtenOffMinor, c)} written off` : undefined} />
        <Figure label="Still owed" value={money(l.owedMinor, c)} strong />
      </View>
      {l.status === "open" ? (
        <View style={styles.start}>
          <Button label="Received money" size="small" accessibilityLabel={`Received money from ${l.person}`} onPress={() => router.push(lentSheet("receive", l.id))} />
        </View>
      ) : null}
      {l.status === "written_off" ? (
        <View style={styles.note}>
          <Text style={dsText.caption}>{writtenOffLine(l)}</Text>
          <View style={styles.start}>
            <Button
              label="Undo “won't get it back”"
              variant="secondary"
              size="small"
              accessibilityLabel={`Undo "won't get it back" for ${l.person}`}
              onPress={() => router.push(lentSheet("undo", l.id))}
            />
          </View>
        </View>
      ) : null}
      {expanded ? <LendingDetail lending={l} /> : null}
    </Card>
  );
}

function Figure({ label, value, sub, strong, danger }: { label: string; value: string; sub?: string; strong?: boolean; danger?: boolean }) {
  return (
    <View style={styles.flex}>
      <Text style={dsText.caption}>{label}</Text>
      <Text style={[strong ? dsText.bodyStrong : dsText.body, styles.num, danger && styles.danger]}>{value}</Text>
      {sub ? <Text style={dsText.caption}>{sub}</Text> : null}
    </View>
  );
}

function LendingDetail({ lending: l }: { lending: Lending }) {
  const router = useRouter();
  const blocked = removeBlockedText(l);
  return (
    <View style={styles.detail}>
      <Text style={dsText.caption}>{lentFromLine(l)}</Text>
      {l.receipts.length > 0 ? (
        <View style={styles.receipts} accessibilityLabel={`Money received from ${l.person}`}>
          <Text style={[dsText.caption, styles.strong]}>Money received</Text>
          {l.receipts.map((r) => (
            <View key={r.eventId} style={styles.receipt}>
              <Text style={[dsText.body, styles.num]}>{receiptLine(r, l.currency)}</Text>
              {l.status !== "written_off" ? (
                <View style={styles.rowActions}>
                  <Button
                    label="Edit"
                    variant="secondary"
                    size="small"
                    accessibilityLabel={`Edit the money received on ${fullDate(r.receivedOn)}`}
                    onPress={() => router.push(lentSheet("editReceipt", l.id, r.eventId))}
                  />
                  <Button
                    label="Remove"
                    variant="secondary"
                    size="small"
                    accessibilityLabel={`Remove the money received on ${fullDate(r.receivedOn)}`}
                    onPress={() => router.push(lentSheet("removeReceipt", l.id, r.eventId))}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <Text style={dsText.caption}>Nothing received yet.</Text>
      )}
      <View style={styles.rowActions}>
        {l.status === "open" ? (
          <Button
            label="Won't get it back"
            variant="secondary"
            size="small"
            accessibilityLabel={`Won't get it back from ${l.person}`}
            onPress={() => router.push(lentSheet("writeOff", l.id))}
          />
        ) : null}
        <Button label="Edit" variant="secondary" size="small" accessibilityLabel={`Edit the money lent to ${l.person}`} onPress={() => router.push(lentSheet("edit", l.id))} />
        {blocked ? null : (
          <Button
            label="Remove"
            variant="secondary"
            size="small"
            accessibilityLabel={`Remove the money lent to ${l.person}`}
            onPress={() => router.push(lentSheet("remove", l.id))}
          />
        )}
      </View>
      {blocked ? <Text style={dsText.caption}>{blocked}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing[3] },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  start: { alignSelf: "flex-start" },
  pressed: { backgroundColor: mobile.colors.canvas },
  total: { fontFamily: fontFamily.heading, fontSize: fontSize["2xl"], color: mobile.colors.ink, fontVariant: ["tabular-nums"] },
  head: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: mobile.tapTarget },
  titleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: spacing[2], rowGap: 4 },
  figures: { flexDirection: "row", gap: spacing[3] },
  num: { fontVariant: ["tabular-nums"] },
  strong: { fontFamily: fontFamily.bodySemibold, color: mobile.colors.ink },
  danger: { fontFamily: fontFamily.bodySemibold, color: mobile.colors.danger },
  note: { gap: spacing[2], padding: spacing[3], borderRadius: mobile.radius.tile, backgroundColor: mobile.colors.canvas },
  detail: { gap: spacing[2], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: mobile.colors.line },
  receipts: { gap: spacing[1] },
  receipt: { gap: 4, paddingVertical: spacing[1] },
  rowActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
});
