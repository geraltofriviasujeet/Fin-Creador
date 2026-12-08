import { type HomeBill, type HomeData, billDisplayMinor, heroText, shortWarnings } from "@fin-creador/api";
import { formatDayMonth } from "@fin-creador/domain";
import { type Href, useRouter } from "expo-router";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  ChevronRight,
  CircleAlert,
  CreditCard,
  FileText,
  HandCoins,
  Info,
  Landmark,
  TrendingUp,
  type LucideIcon,
  ScanLine,
  Sparkles,
  Wallet,
} from "lucide-react-native";
import { recordSipSheet } from "@/lib/investments-data";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { formatAmount } from "@/components/ds/logic";
import { AmountText, BottomSheet, Button, Card, IconTile, ListRow, ProgressBar, SectionHeader, WarningBanner } from "@/components/ds";
import { ImportUpiSheet } from "@/components/import-upi-sheet";
import { categoryIcon } from "@/components/transactions/entry-icon";
import { lentSheet } from "@/lib/loans-data";
import { handOverToRoma } from "@/lib/roma-handover";
import { useTransactions } from "@/lib/transactions-store";
import { dsText, fontFamily, mobile, spacing } from "@/theme";

// Home's sections (design-spec §5). Every figure comes from HomeData (packages/api buildHome);
// amounts go through AmountText / formatAmount, dates through the domain formatters.

const addSheet = (type: "expense" | "income" | "transfer"): Href => ({ pathname: "/add", params: { type } });

/**
 * Safe to spend on Home (13e PR 2: a calmer card after the real-device test). The card keeps
 * the title, the big figure and its "a day · until" or limit wording, a shortfall or what is
 * left or over today, and the spent bar. Tapping it opens the details: the explanation, the
 * three figures, the safety note and "Set a daily limit" / "Change limit".
 */
export function HeroCard({ home }: { home: HomeData }) {
  const hero = heroText(home);
  const card = hero.limitCard;
  const [details, setDetails] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={card ? card.label : hero.label}
        accessibilityHint="Opens how Safe to spend is worked out"
        onPress={() => setDetails(true)}
        style={({ pressed }) => [pressed && styles.pressed]}
        testID="safe-to-spend"
      >
        <Card tone="forest" style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.heroTitleRow}>
              <Text style={[dsText.label, styles.onForestMuted]}>{hero.title}</Text>
              <ChevronRight size={18} color={mobile.colors.onForestMuted} />
            </View>
            {card ? (
              // With a limit (14.1): "₹900 left of your ₹1,000 daily limit", "Limit reached", or
              // "₹120 over today's limit" in the warning colour (never a big ₹0).
              <View style={styles.heroLine}>
                {card.amountMinor !== null ? (
                  <AmountText
                    minor={card.amountMinor}
                    currency={home.currency}
                    size="hero"
                    onDark
                    style={card.state === "over" ? styles.warningOnForest : undefined}
                  />
                ) : null}
                <Text
                  style={
                    card.state === "reached"
                      ? [dsText.hero, styles.onForest]
                      : [dsText.body, card.state === "over" ? styles.warningOnForest : styles.onForestMuted]
                  }
                >
                  {card.text}
                </Text>
              </View>
            ) : (
              <View style={styles.heroLine}>
                <AmountText minor={hero.amountMinor} currency={home.currency} size="hero" onDark />
                <Text style={[dsText.body, styles.onForestMuted]}>{hero.cardSuffix}</Text>
              </View>
            )}
            {(card ? [] : hero.cardLines).map((line, i) =>
              hero.short && i === 0 ? (
                // The shortfall reads as a problem: warning colour and icon (never lime, which reads as good).
                <View key={line} style={styles.shortLine}>
                  <CircleAlert size={18} color={mobile.colors.warningOnForest} style={styles.shortIcon} />
                  <Text style={[dsText.bodyStrong, styles.warningOnForest, styles.shrink]}>{line}</Text>
                </View>
              ) : (
                <Text key={line} style={[dsText.bodyStrong, styles.onForest]}>
                  {line}
                </Text>
              ),
            )}
          </View>
          {hero.spentBar ? (
            <View style={styles.bar}>
              <ProgressBar value={hero.spentBar.value} label={hero.spentBar.label} warnAt={null} color={mobile.colors.lime} />
              <Text style={[dsText.caption, styles.onForestMuted]}>{hero.spentBar.text}</Text>
              {card ? <Text style={[dsText.caption, styles.onForestMuted]}>{card.moneyLeftLine}</Text> : null}
            </View>
          ) : null}
        </Card>
      </Pressable>
      <HeroDetails home={home} visible={details} onClose={() => setDetails(false)} />
    </>
  );
}

/** The hero's details sheet: how the figure is worked out, the three figures, the limit button. */
function HeroDetails({ home, visible, onClose }: { home: HomeData; visible: boolean; onClose: () => void }) {
  const hero = heroText(home);
  return (
    <BottomSheet visible={visible} title={hero.title} onClose={onClose}>
      {hero.detailLines.map((line) => (
        <Text key={line} style={dsText.body}>
          {line}
        </Text>
      ))}
      <View style={styles.figures}>
        {hero.figures.map((f) => (
          <View
            key={f.label}
            style={styles.figure}
            accessible
            accessibilityLabel={`${f.label}: ${formatAmount(f.minor, { currency: home.currency }).label}${f.caption ? `, ${f.caption}` : ""}`}
          >
            <Text style={dsText.label}>{f.label}</Text>
            <AmountText minor={f.minor} currency={home.currency} size="body" />
            {f.caption ? <Text style={dsText.label}>{f.caption}</Text> : null}
          </View>
        ))}
      </View>
      {/* The safety note: information only (same text as web). */}
      {hero.note ? (
        <View style={styles.noteLine}>
          <Info size={14} color={mobile.colors.muted} style={styles.noteIcon} />
          <Text style={[dsText.caption, styles.shrink]}>{hero.note}</Text>
        </View>
      ) : null}
      <SpendLimitButton home={home} onOpen={onClose} />
    </BottomSheet>
  );
}

/**
 * "Set a daily limit" / "Change limit" (pre-13b 2 PR 4), opening the spend limit sheet. A limit
 * in another currency than the profile's isn't in home.limit, so the saved one is checked too.
 * The details sheet closes first, so the limit sheet never opens over it.
 */
function SpendLimitButton({ home, onOpen }: { home: HomeData; onOpen: () => void }) {
  const router = useRouter();
  const { state } = useTransactions();
  const stored = state.status === "ready" ? state.spendLimit?.limit : null;
  const saved = home.limit !== null || !!stored;
  return (
    <Button
      label={saved ? "Change limit" : "Set a daily limit"}
      variant="secondary"
      fullWidth
      accessibilityHint="Opens the daily spend limit"
      onPress={() => {
        onOpen();
        router.push("/sheets/spend-limit");
      }}
    />
  );
}

function QuickAction({ icon, tint, label, onPress }: { icon: LucideIcon; tint: "peach" | "mint" | "lavender" | "blue"; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <IconTile icon={icon} tint={tint} />
      <Text style={styles.actionLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function QuickActions() {
  const router = useRouter();
  const [upi, setUpi] = useState(false);
  return (
    <>
      <View style={styles.actions} accessibilityRole="toolbar" accessibilityLabel="Quick actions">
        <QuickAction icon={ArrowUpRight} tint="peach" label="Expense" onPress={() => router.push(addSheet("expense"))} />
        <QuickAction icon={ArrowDownLeft} tint="mint" label="Income" onPress={() => router.push(addSheet("income"))} />
        <QuickAction icon={ScanLine} tint="lavender" label="Import UPI" onPress={() => setUpi(true)} />
        <QuickAction icon={ArrowLeftRight} tint="blue" label="Transfer" onPress={() => router.push(addSheet("transfer"))} />
      </View>
      <ImportUpiSheet visible={upi} onClose={() => setUpi(false)} />
    </>
  );
}

const BILL_ICONS: Record<HomeBill["kind"], LucideIcon> = { bill: CalendarClock, emi: Landmark, card: CreditCard, borrowing: HandCoins, statutory: FileText, sip: TrendingUp };

export function ComingUp({ home }: { home: HomeData }) {
  const router = useRouter();
  const warnings = shortWarnings(home);
  return (
    <View style={styles.section}>
      <SectionHeader title="Coming up" action={{ label: "See all", onPress: () => router.push("/recurring"), accessibilityLabel: "See all bills that repeat" }} />
      {warnings.map((w) => (
        <WarningBanner key={w} message={w} />
      ))}
      <Card>
        {home.comingUp.length === 0 ? (
          <Text style={[dsText.body, styles.muted]}>No bills, EMIs or card dues in the next 30 days.</Text>
        ) : (
          home.comingUp.map((b) => (
            <ListRow
              key={b.id}
              icon={b.kind === "bill" ? categoryIcon(b.icon) : BILL_ICONS[b.kind]}
              tint="peach"
              title={b.name}
              subtitle={
                b.sip && b.dueDate <= home.today
                  ? `Record this SIP · ${formatDayMonth(b.dueDate)}`
                  : `${formatDayMonth(b.dueDate)} · ${b.sip && !b.accountId ? "Not taken from an account" : (b.accountName ?? "No account set")}`
              }
              tag={b.overdue ? "Overdue" : b.sip && b.dueDate === home.today ? "Due today" : undefined}
              tagTone="warning"
              amount={{ minor: billDisplayMinor(b), direction: "out", currency: b.currency }}
              // "Record this SIP" (14.8c): one tap opens the record sheet once it is due.
              onPress={b.sip && b.dueDate <= home.today ? () => router.push(recordSipSheet(b.sip!.sipId, b.sip!.date)) : undefined}
            />
          ))
        )}
        {home.comingUpMore > 0 ? <Text style={[dsText.caption, styles.more]}>{`${home.comingUpMore} more in the next 30 days`}</Text> : null}
        {home.dueBack.length > 0 ? <DueBackList home={home} /> : null}
      </Card>
    </View>
  );
}

/** At most this many "Due back" rows; the rest are on Loans & dues (the web's limit). */
const DUE_BACK_LIMIT = 3;

/**
 * Money lent expected back (decisions log 2026-11-29 "Money lent"): money coming in, so it is
 * listed under the bills and never subtracted from Safe to spend. A row opens Received money.
 */
function DueBackList({ home }: { home: HomeData }) {
  const router = useRouter();
  const rows = home.dueBack.slice(0, DUE_BACK_LIMIT);
  const more = home.dueBack.length - rows.length;
  return (
    <View testID="due-back" style={styles.dueBack}>
      <Text style={[dsText.caption, styles.strong]}>Money lent, due back · not counted in Safe to spend</Text>
      {rows.map((d) => (
        <ListRow
          key={d.lendingId}
          icon={ArrowDownLeft}
          tint="mint"
          title={d.person}
          subtitle={`${formatDayMonth(d.expectedOn)} · money lent`}
          tag={d.overdue ? "Overdue" : "Due back"}
          tagTone={d.overdue ? "warning" : "neutral"}
          amount={{ minor: d.owedMinor, direction: "in", whole: true, currency: d.currency }}
          onPress={() => router.push(lentSheet("receive", d.lendingId))}
        />
      ))}
      <Pressable accessibilityRole="link" onPress={() => router.push("/loans")} style={({ pressed }) => [styles.dueBackLink, pressed && styles.pressedText]}>
        <Text style={styles.linkText}>{more > 0 ? `${more} more on Money lent` : "Open Money lent"}</Text>
        <ChevronRight size={16} color={mobile.colors.ink} />
      </Pressable>
    </View>
  );
}

export function WhereItWent({ home }: { home: HomeData }) {
  const { where, currency } = home;
  return (
    <View style={styles.section}>
      <SectionHeader title="Where it went" />
      <Card>
        {where.categories.length === 0 ? (
          <Text style={[dsText.body, styles.muted]}>No spending recorded this month yet.</Text>
        ) : (
          <>
            <View style={styles.totalLine}>
              <Text style={dsText.caption}>Spent this month</Text>
              <AmountText minor={where.spentMinor} currency={currency} size="title" />
            </View>
            {where.categories.map((c) => (
              <View key={c.id} style={styles.category}>
                <ListRow icon={categoryIcon(c.icon)} tint="grey" title={c.name} amount={{ minor: c.spentMinor, currency }} />
                {c.budget ? (
                  <ProgressBar
                    value={c.budget.usedBps / 10_000}
                    label={`${c.name}: ${c.budget.usedBps >= 10_000 ? "over" : "within"} budget`}
                  />
                ) : null}
                {c.budget ? (
                  <View style={styles.budgetLine}>
                    <Text style={dsText.caption}>Budget left</Text>
                    <AmountText minor={c.budget.leftMinor} currency={currency} size="caption" />
                  </View>
                ) : null}
              </View>
            ))}
          </>
        )}
      </Card>
    </View>
  );
}

const ACCOUNT_ICONS = { bank: Landmark, cash: Banknote, other: Wallet } as const;

export function YourMoney({ home }: { home: HomeData }) {
  const router = useRouter();
  const { money, currency } = home;
  return (
    <View style={styles.section}>
      <SectionHeader title="Your money" action={{ label: "See all", onPress: () => router.push("/income"), accessibilityLabel: "See all accounts and income" }} />
      <Card>
        {money.accounts.map((a) => (
          <ListRow
            key={a.id}
            icon={ACCOUNT_ICONS[a.kind]}
            tint="mint"
            title={a.label}
            subtitle={a.inTotal ? undefined : `${a.currency}, not in the total`}
            amount={{ minor: a.balanceMinor, currency: a.currency }}
          />
        ))}
        <View style={styles.totalLine}>
          <Text style={dsText.bodyStrong}>Total available</Text>
          <AmountText minor={money.totalMinor} currency={currency} size="title" />
        </View>
      </Card>
    </View>
  );
}

export function AskRomaCard() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Ask Roma"
      accessibilityHint="Opens Roma, your finance agent"
      onPress={() => {
        // An empty box: clears a question a goal filled in and left unsent.
        handOverToRoma("");
        router.navigate("/roma");
      }}
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      <Card style={styles.roma}>
        <IconTile icon={Sparkles} tint="lavender" />
        <View style={styles.flex}>
          <Text style={dsText.cardTitle}>Ask Roma</Text>
          <Text style={dsText.caption}>Questions about your spending, bills and goals.</Text>
        </View>
        <ChevronRight size={20} color={mobile.colors.mutedSubtle} />
      </Card>
    </Pressable>
  );
}

/** Grey blocks in Home's layout while it loads. */
export function HomeSkeleton() {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading Home" style={styles.skeleton}>
      <View style={[styles.block, styles.heroBlock]} />
      <View style={styles.actions}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.block, styles.actionBlock]} />
        ))}
      </View>
      <View style={[styles.block, styles.listBlock]} />
      <View style={[styles.block, styles.listBlock]} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { gap: spacing[4] },
  heroTop: { gap: spacing[1] },
  heroTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[2] },
  heroLine: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", columnGap: spacing[2] },
  onForest: { color: mobile.colors.onForest },
  onForestMuted: { color: mobile.colors.onForestMuted },
  warningOnForest: { color: mobile.colors.warningOnForest },
  shortLine: { flexDirection: "row", alignItems: "flex-start", gap: spacing[2] },
  shortIcon: { marginTop: 2 },
  shrink: { flexShrink: 1 },
  bar: { gap: spacing[1] },
  noteLine: { flexDirection: "row", alignItems: "flex-start", gap: spacing[1] },
  noteIcon: { marginTop: 2 },
  figures: { flexDirection: "row", gap: spacing[3] },
  figure: { flex: 1, gap: 2 },
  actions: { flexDirection: "row", gap: spacing[2] },
  action: {
    flex: 1,
    alignItems: "center",
    gap: spacing[1],
    paddingVertical: spacing[3],
    borderRadius: mobile.radius.tile,
    backgroundColor: mobile.colors.surface,
    minHeight: mobile.tapTarget,
  },
  actionLabel: { ...dsText.label, color: mobile.colors.ink },
  pressed: { opacity: 0.75 },
  section: { gap: spacing[2] },
  muted: { color: mobile.colors.muted },
  more: { paddingTop: spacing[2] },
  strong: { fontFamily: fontFamily.bodySemibold, color: mobile.colors.ink },
  dueBack: { marginTop: spacing[3], paddingTop: spacing[3], borderTopWidth: 1, borderTopColor: mobile.colors.line },
  dueBackLink: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: mobile.tapTarget, alignSelf: "flex-start" },
  pressedText: { opacity: 0.7 },
  linkText: { fontFamily: fontFamily.bodySemibold, fontSize: mobile.type.caption.size + 1, color: mobile.colors.ink, textDecorationLine: "underline" },
  totalLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: spacing[2] },
  budgetLine: { flexDirection: "row", justifyContent: "space-between" },
  category: { gap: spacing[1], paddingBottom: spacing[2] },
  roma: { flexDirection: "row", alignItems: "center", gap: spacing[3] },
  skeleton: { gap: spacing[4] },
  block: { backgroundColor: mobile.colors.line, borderRadius: mobile.radius.card },
  heroBlock: { height: 220, backgroundColor: mobile.colors.forest, opacity: 0.25 },
  actionBlock: { flex: 1, height: 84, borderRadius: mobile.radius.tile },
  listBlock: { height: 160 },
});
