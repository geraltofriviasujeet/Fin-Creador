import { type LoanItem, fullDate, money } from "@fin-creador/api";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";
import { ChevronRight, ExternalLink } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { BottomSheet, Button, Card, ProgressBar, Tag } from "@/components/ds";
import { getPublicEnv } from "@/lib/env";
import { loanHref, paySheet } from "@/lib/loans-data";
import { dueAmount, emisPaid, emisPaidText, loanBadgeTag } from "@/lib/loans-text";
import { dsText, fontFamily, fontSize, mobile, spacing } from "@/theme";

// Loans on the phone (Sprint 13c PR 4a, design-spec §5 "Loans & EMIs: next EMI, Pay button, EMIs
// paid bar"). Figures from the web's view (buildLoansView); exact amounts.

/** The web's Loans & Liabilities page and its statement import (apps/web/app/(app)/loans-liabilities). */
export const LOANS_WEB_PATH = "/loans-liabilities";
export const LOAN_IMPORT_WEB_PATH = "/loans-liabilities/import";
export const NOT_IN_TOTAL = "Loans are not in Total available";

export function webUrl(path: string): string {
  return `${getPublicEnv().webUrl.replace(/\/+$/, "")}${path}`;
}

/** A loan in the list: name, status, owed, the next EMI with Pay, and the EMIs paid bar. */
export function LoanCard({ item, today }: { item: LoanItem; today: string }) {
  const router = useRouter();
  const { loan, next } = item;
  const tag = loanBadgeTag(item.badge);
  const paid = emisPaid(item);
  const c = loan.currency;
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens the loan"
        onPress={() => router.push(loanHref(loan.id))}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}
      >
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <Text style={[dsText.cardTitle, styles.shrink]} numberOfLines={2}>
              {item.name}
            </Text>
            <Tag label={tag.label} tone={tag.tone} />
          </View>
          <Text style={dsText.caption}>
            {loan.nickname ? `${loan.lender} · ` : ""}
            {item.typeLabel}
          </Text>
        </View>
        <ChevronRight size={18} color={mobile.colors.mutedSubtle} />
      </Pressable>
      <View style={styles.figures}>
        <View style={styles.flex}>
          <Text style={dsText.caption}>Owed</Text>
          <Text style={styles.amount}>{money(item.outstandingMinor, c)}</Text>
        </View>
        <View style={[styles.flex, styles.right]}>
          <Text style={dsText.caption}>Next EMI</Text>
          {next ? (
            <>
              <Text style={styles.amount}>{money(dueAmount(next), c)}</Text>
              <Text style={dsText.caption}>{next.dueDate < today ? `Overdue · ${fullDate(next.dueDate)}` : fullDate(next.dueDate)}</Text>
            </>
          ) : (
            <Text style={dsText.body}>None</Text>
          )}
        </View>
      </View>
      {paid.total > 0 ? (
        <View style={styles.bar}>
          <ProgressBar value={paid.paid / paid.total} label={`${item.name}: ${emisPaidText(paid)}`} warnAt={null} />
          <Text style={dsText.caption}>{emisPaidText(paid)}</Text>
        </View>
      ) : null}
      {next?.plannedOn ? (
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
      {next ? (
        <View style={styles.start}>
          <Button label="Pay EMI" size="small" onPress={() => router.push(paySheet("pay", next.id))} accessibilityLabel={`Pay ${next.label} of ${item.name}`} />
        </View>
      ) : null}
    </Card>
  );
}

/** Loan statement import and card statement PDF import open the web for now. */
export function OpenOnWebSheet({ visible, onClose, title, heading, body, path }: {
  visible: boolean;
  onClose: () => void;
  title: string;
  heading: string;
  body: string;
  path: string;
}) {
  const [failed, setFailed] = useState(false);
  const close = () => {
    setFailed(false);
    onClose();
  };
  const open = async () => {
    setFailed(false);
    try {
      await WebBrowser.openBrowserAsync(webUrl(path));
      close();
    } catch {
      setFailed(true);
    }
  };
  return (
    <BottomSheet visible={visible} title={title} onClose={close}>
      <View style={styles.sheet}>
        <Text style={dsText.bodyStrong}>{heading}</Text>
        <Text style={dsText.body}>{body}</Text>
        {failed ? (
          <Text accessibilityRole="alert" style={styles.short}>
            We couldn&apos;t open the browser. Please try again.
          </Text>
        ) : null}
        <Button label="Open on the web" icon={ExternalLink} fullWidth onPress={() => void open()} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  right: { alignItems: "flex-end" },
  start: { alignSelf: "flex-start" },
  pressed: { backgroundColor: mobile.colors.canvas },
  head: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: mobile.tapTarget },
  titleRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: spacing[2], rowGap: 4 },
  figures: { flexDirection: "row", gap: spacing[3] },
  amount: { fontFamily: fontFamily.heading, fontSize: fontSize.lg, color: mobile.colors.ink, fontVariant: ["tabular-nums"] },
  bar: { gap: 4 },
  short: { ...dsText.caption, fontFamily: fontFamily.bodySemibold, color: mobile.colors.warning },
  sheet: { gap: spacing[3] },
});
