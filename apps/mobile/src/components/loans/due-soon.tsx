import { type LoansView, fullDate, money, reminderText } from "@fin-creador/api";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Card, SectionHeader, Tag } from "@/components/ds";
import { DUE_SOON_ACTION, hasLiabilities, reminderHref } from "@/lib/due-soon";
import { dsText, mobile, spacing } from "@/theme";

// "Due soon" at the top of Loans & liabilities (13e PR 3): the web page's card
// (apps/web/components/loans/due-soon.tsx) from the same view.reminders: EMIs, card bills and
// statements, borrowing, statutory dues and money lent due back, overdue, today or tomorrow. Each
// row's button opens the sheet the web's opens (the one Pay sheet, Enter statement, Received money).

export function DueSoonSection({ view }: { view: LoansView }) {
  const router = useRouter();
  if (!hasLiabilities(view)) return null;
  return (
    <View testID="due-soon" style={styles.section}>
      <SectionHeader title="Due soon" />
      <Card style={view.reminders.length > 0 ? styles.list : undefined}>
        {view.reminders.length === 0 ? (
          <Text style={dsText.body}>Nothing due today or tomorrow.</Text>
        ) : (
          view.reminders.map((r, i) => {
            const action = r.reason === "statement" ? "Enter statement" : DUE_SOON_ACTION[r.source];
            const name =
              r.reason === "statement" ? `Enter the ${r.name} statement` : r.source === "lent" ? `Received money from ${r.name}` : `${action} ${r.label} of ${r.name}`;
            const href = reminderHref(r);
            const detail = [
              r.label,
              r.dueDate ? `due ${fullDate(r.dueDate)}` : null,
              r.plannedOn ? `planned ${fullDate(r.plannedOn)}${r.plannedAccountName ? ` from ${r.plannedAccountName}` : ""}` : null,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <View key={r.id} style={[styles.row, i > 0 && styles.divider]}>
                <View style={styles.titleRow}>
                  <Text style={[dsText.bodyStrong, styles.shrink]} numberOfLines={1}>
                    {r.name}
                  </Text>
                  <Tag label={reminderText(r)} tone={r.reason === "overdue" ? "danger" : "neutral"} />
                </View>
                <Text style={[dsText.caption, styles.num]}>{detail}</Text>
                <View style={styles.actionRow}>
                  {r.amountMinor !== null ? <Text style={[dsText.bodyStrong, styles.num, styles.flex]}>{money(r.amountMinor, r.currency)}</Text> : <View style={styles.flex} />}
                  {href ? <Button label={action} variant="secondary" size="small" accessibilityLabel={name} onPress={() => router.push(href)} /> : null}
                </View>
              </View>
            );
          })
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing[2] },
  list: { gap: 0, paddingVertical: spacing[1] },
  row: { gap: 4, paddingVertical: spacing[3] },
  divider: { borderTopWidth: 1, borderTopColor: mobile.colors.line },
  titleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: spacing[2], rowGap: 4 },
  actionRow: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  num: { fontVariant: ["tabular-nums"] },
});
