import type { Href } from "expo-router";
import { CreditCard, Landmark, LineChart, type LucideIcon, ReceiptText, Sparkles, Target, Wallet } from "lucide-react-native";
import { useEffect, useState } from "react";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/app-text";
import { Button, IconTile } from "@/components/ds";
import { TUTORIAL_CARDS, TUTORIAL_TITLE, type TutorialCard, tutorialStep } from "@/lib/tutorial";
import { colors, dsText, fontFamily, mobile, spacing } from "@/theme";

// "How FinCreador works" (14.0c): seven short cards, one at a time. Skip on every card,
// Back / Next, "Get started" on the last; "Show me" closes it and opens that screen.

const ICONS: Record<TutorialCard["id"], { icon: LucideIcon; tint: "mint" | "peach" | "blue" | "lavender" | "grey" }> = {
  account: { icon: Landmark, tint: "mint" },
  income: { icon: Wallet, tint: "mint" },
  expense: { icon: ReceiptText, tint: "peach" },
  budget: { icon: Target, tint: "blue" },
  loans: { icon: CreditCard, tint: "peach" },
  investments: { icon: LineChart, tint: "lavender" },
  roma: { icon: Sparkles, tint: "lavender" },
};

export function Tutorial({ onClose, onShowMe }: { onClose: () => void; onShowMe: (href: Href) => void }) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const card = TUTORIAL_CARDS[index]!;
  const last = index === TUTORIAL_CARDS.length - 1;
  const { icon, tint } = ICONS[card.id];

  // Android back: the previous card, or close from the first.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (index > 0) setIndex(index - 1);
      else onClose();
      return true;
    });
    return () => sub.remove();
  }, [index, onClose]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing[3], paddingBottom: insets.bottom + spacing[4] }]}>
      <View style={styles.top}>
        <Text style={styles.kicker} accessibilityRole="header">
          {TUTORIAL_TITLE}
        </Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Skip the tour" onPress={onClose} hitSlop={12} style={styles.skip}>
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>

      <View style={styles.card} accessible accessibilityLabel={`${tutorialStep(index)}. ${card.title}. ${card.body}`}>
        <IconTile icon={icon} tint={tint} size={52} />
        <Text style={styles.step}>{tutorialStep(index)}</Text>
        <Text style={styles.title}>{card.title}</Text>
        <Text style={styles.body}>{card.body}</Text>
      </View>
      <View style={styles.showMe}>
        <Button label="Show me" variant="secondary" onPress={() => onShowMe(card.href)} />
      </View>

      <View style={styles.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {TUTORIAL_CARDS.map((c, i) => (
          <View key={c.id} style={[styles.dot, i === index && styles.dotOn]} />
        ))}
      </View>

      <View style={styles.nav}>
        <View style={styles.navButton}>
          {index > 0 ? <Button label="Back" variant="secondary" fullWidth onPress={() => setIndex(index - 1)} /> : null}
        </View>
        <View style={styles.navButton}>
          <Button label={last ? "Get started" : "Next"} fullWidth onPress={() => (last ? onClose() : setIndex(index + 1))} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, paddingHorizontal: spacing[5], gap: spacing[4] },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  kicker: { ...dsText.label, color: colors.muted },
  skip: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing[2] },
  skipText: { fontFamily: fontFamily.bodySemibold, fontSize: mobile.fontSize.base, color: colors.ink },
  card: {
    marginTop: "auto",
    backgroundColor: colors.surface,
    borderRadius: mobile.radius.card,
    padding: spacing[5],
    gap: spacing[2],
  },
  step: { ...dsText.caption, color: colors.muted, marginTop: spacing[2] },
  title: { fontFamily: fontFamily.heading, fontSize: mobile.fontSize.xl, color: colors.ink },
  body: { ...dsText.body, color: colors.ink },
  showMe: { alignItems: "flex-start" },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: "auto" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.line },
  dotOn: { width: 18, backgroundColor: colors.ink },
  nav: { flexDirection: "row", gap: spacing[3] },
  navButton: { flex: 1 },
});
