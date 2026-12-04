import { Briefcase, CarFront, CreditCard, Home, Landmark, LineChart, PiggyBank, ShoppingBag, Sparkles, UtensilsCrossed, Wallet } from "lucide-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { AmountText, IconTile, ProgressBar } from "@/components/ds";
import type { TutorialCard } from "@/lib/tutorial";
import { colors, dsText, fontFamily, mobile, spacing } from "@/theme";

// The picture on each tutorial page (14.1): two small, tilted mock cards built from our own
// components. Demo values only, never the person's data. Decorative: the title and text under
// it say the same thing, so screen readers skip it. Static tilt, no animation.

/** One mock card's content. */
function MockRow({ icon, tint, title, subtitle, amount }: { icon: Parameters<typeof IconTile>[0]["icon"]; tint: Parameters<typeof IconTile>[0]["tint"]; title: string; subtitle: string; amount?: { minor: number; direction?: "in" | "out" } }) {
  return (
    <View style={styles.row}>
      <IconTile icon={icon} tint={tint} size={36} />
      <View style={styles.rowText}>
        <Text style={dsText.bodyStrong} numberOfLines={1}>
          {title}
        </Text>
        <Text style={dsText.caption} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {amount ? <AmountText minor={amount.minor} direction={amount.direction} whole /> : null}
    </View>
  );
}

function MockBudget({ label, spent, limit }: { label: string; spent: number; limit: number }) {
  return (
    <View style={styles.budget}>
      <View style={styles.row}>
        <IconTile icon={label === "Food" ? UtensilsCrossed : ShoppingBag} tint={label === "Food" ? "peach" : "lavender"} size={36} />
        <View style={styles.rowText}>
          <Text style={dsText.bodyStrong}>{label}</Text>
          <View style={styles.inline}>
            <AmountText minor={spent} whole size="caption" />
            <Text style={dsText.caption}> of </Text>
            <AmountText minor={limit} whole size="caption" />
          </View>
        </View>
      </View>
      <ProgressBar value={spent / limit} label={`${label} budget used`} />
    </View>
  );
}

function Bubble({ from, children }: { from: "me" | "roma"; children: ReactNode }) {
  return (
    <View style={styles.bubble}>
      {from === "roma" ? (
        <View style={styles.inline}>
          <Sparkles size={14} color={mobile.colors.ink} />
          <Text style={styles.bubbleWho}> Roma</Text>
        </View>
      ) : null}
      <Text style={from === "me" ? styles.bubbleTextMe : dsText.body}>{children}</Text>
    </View>
  );
}

function AccountCard() {
  return (
    <View style={styles.forestInner}>
      <View style={styles.inline}>
        <Landmark size={16} color={mobile.colors.onForestMuted} />
        <Text style={styles.forestLabel}> Canara Bank · Savings</Text>
      </View>
      <AmountText minor={4_250_000} whole size="title" onDark style={styles.forestAmount} />
      <Text style={styles.forestLabel}>•••• 4821</Text>
    </View>
  );
}

type Pair = { a: ReactNode; b: ReactNode; aForest?: boolean };

const PAIRS: Record<TutorialCard["id"], Pair> = {
  account: {
    a: <AccountCard />,
    aForest: true,
    b: <MockRow icon={Wallet} tint="mint" title="Cash" subtitle="In hand" amount={{ minor: 320_000 }} />,
  },
  income: {
    a: <MockRow icon={Wallet} tint="mint" title="Salary" subtitle="1 Dec · Canara Bank" amount={{ minor: 8_500_000, direction: "in" }} />,
    b: <MockRow icon={Briefcase} tint="blue" title="Freelance" subtitle="28 Nov · Cash" amount={{ minor: 1_200_000, direction: "in" }} />,
  },
  expense: {
    a: <MockRow icon={UtensilsCrossed} tint="peach" title="Swiggy" subtitle="Food · Today" amount={{ minor: 34_900, direction: "out" }} />,
    b: <MockRow icon={CarFront} tint="blue" title="Uber" subtitle="Travel · Yesterday" amount={{ minor: 21_200, direction: "out" }} />,
  },
  budget: {
    a: <MockBudget label="Food" spent={420_000} limit={600_000} />,
    b: <MockBudget label="Shopping" spent={180_000} limit={300_000} />,
  },
  loans: {
    a: <MockRow icon={Home} tint="peach" title="Home loan EMI" subtitle="Due 5 Dec" amount={{ minor: 1_840_000 }} />,
    b: <MockRow icon={CreditCard} tint="lavender" title="Credit card" subtitle="Due 12 Dec" amount={{ minor: 765_000 }} />,
  },
  investments: {
    a: <MockRow icon={LineChart} tint="lavender" title="NIFTYBEES" subtitle="ETF · +4.2%" amount={{ minor: 6_420_000 }} />,
    b: <MockRow icon={PiggyBank} tint="mint" title="Flexi cap fund" subtitle="Mutual fund · +9.1%" amount={{ minor: 12_500_000 }} />,
  },
  roma: {
    a: <Bubble from="me">How much did I spend on food this month?</Bubble>,
    aForest: true,
    b: <Bubble from="roma">₹4,200 so far: 70% of your Food budget, with 9 days to go.</Bubble>,
  },
};

export function TutorialCollage({ id, width, height }: { id: TutorialCard["id"]; width: number; height: number }) {
  const pair = PAIRS[id];
  const cardWidth = Math.min(width * 0.74, 300);
  return (
    <View style={[styles.stage, { height }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.card, pair.aForest && styles.cardForest, styles.cardA, { width: cardWidth }]}>{pair.a}</View>
      <View style={[styles.card, styles.cardB, { width: cardWidth }]}>{pair.b}</View>
    </View>
  );
}

const shadow = {
  shadowColor: colors.nav,
  shadowOpacity: 0.12,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 8 },
  elevation: 6,
} as const;

const styles = StyleSheet.create({
  stage: { backgroundColor: colors.mint, borderRadius: mobile.radius.card, overflow: "hidden" },
  card: { position: "absolute", backgroundColor: colors.surface, borderRadius: mobile.radius.tileLg, padding: 14, ...shadow },
  cardForest: { backgroundColor: mobile.colors.forest },
  cardA: { top: "20%", left: "6%", transform: [{ rotate: "-6deg" }] },
  cardB: { bottom: "18%", right: "6%", transform: [{ rotate: "5deg" }] },
  row: { flexDirection: "row", alignItems: "center", gap: spacing[3] },
  rowText: { flex: 1, minWidth: 0 },
  inline: { flexDirection: "row", alignItems: "center" },
  budget: { gap: spacing[2] },
  forestInner: { gap: spacing[1] },
  forestLabel: { fontFamily: fontFamily.body, fontSize: mobile.fontSize.xs, color: mobile.colors.onForestMuted },
  forestAmount: { marginVertical: 2 },
  bubble: { gap: spacing[1] },
  bubbleTextMe: { ...dsText.body, color: mobile.colors.onForest },
  bubbleWho: { fontFamily: fontFamily.bodySemibold, fontSize: mobile.fontSize.xs, color: mobile.colors.ink },
});
