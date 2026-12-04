import { ROMA_INFORMATIONAL, basisLabels, boldParts } from "@fin-creador/api";
import { type RomaChatAnswer, checkedPlanSchema } from "@fin-creador/schemas";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { ChevronDown, ChevronUp, Sparkles } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Tag } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { romaWebUrl } from "@/lib/roma-data";
import { showPlan, usePlanGoal } from "@/lib/roma-plan-handover";
import { PlanSummary } from "./plan-view";
import { RateAnswer } from "./rate-answer";
import { checkLabel, periodTag, splitVerdict, webPrice, webTotal } from "@/lib/roma-text";
import { dsText, fontFamily, mobile, spacing } from "@/theme";

// One of Roma's answers on the phone (13d PR 3, design-spec §5 Roma): the verdict first (a
// check's own verdict, or the answer's first sentence), then the working table of figures, the
// tags (what was read and the period) and "Informational only". Check cards, tax, knowledge base
// sources and web estimates as on the web (apps/web/components/roma/roma-chat.tsx), every value
// as the route sent it: the phone works nothing out. A plan (13d PR 6) shows its summary card and
// opens in the plan sheet; one whose shape this build doesn't know opens on the web.

type Answer = RomaChatAnswer;

/** Roma's mark: the sparkle on lime. */
export function RomaMark({ size = 36 }: { size?: number }) {
  return (
    <View style={[styles.mark, { width: size, height: size }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Sparkles size={size / 2.2} color={mobile.colors.ink} />
    </View>
  );
}

const bold = (text: string) =>
  boldParts(text).map((p, i) =>
    p.bold ? (
      <Text key={i} style={styles.strong}>
        {p.text}
      </Text>
    ) : (
      p.text
    ),
  );

export function QuestionBubble({ text }: { text: string }) {
  return (
    <View style={styles.bubble} accessible accessibilityLabel={`You asked: ${text}`}>
      <Text style={styles.bubbleText}>{text}</Text>
    </View>
  );
}

/** `today`: the person's today (YYYY-MM-DD), the date a plan answered now was made. */
export function RomaAnswer({ answer, today }: { answer: Answer; today: string }) {
  const tags = [...basisLabels(answer.basis), ...answer.periods.map(periodTag)];
  return (
    <View style={styles.reply} testID="roma-answer">
      <RomaMark />
      <View style={styles.replyBody}>
        <Text style={dsText.label}>Roma</Text>
        {answer.plan ? <PlanAnswer answer={answer} today={today} /> : <AnswerBody answer={answer} />}
        {tags.length > 0 ? (
          <View style={styles.tags} accessibilityLabel={`Tags: ${tags.join(", ")}`}>
            {tags.map((t) => (
              <Tag key={t} label={t} tone={t === "From your records" ? "positive" : "neutral"} />
            ))}
          </View>
        ) : null}
        <Text style={dsText.caption}>{ROMA_INFORMATIONAL}</Text>
        {answer.messageId ? <RateAnswer key={answer.messageId} messageId={answer.messageId} initial={answer.rating ?? null} /> : null}
        {answer.descriptionsNotice ? (
          <FormMessage tone="info" message="Roma left out the descriptions of these entries. You can allow them from Roma on the web." />
        ) : null}
        {!answer.saved ? <Text style={dsText.caption}>This answer couldn’t be saved to your conversations.</Text> : null}
      </View>
    </View>
  );
}

function AnswerBody({ answer }: { answer: Answer }) {
  const { verdict, rest } = splitVerdict(answer);
  return (
    <View style={styles.stack}>
      {answer.checks?.map((c, i) => (
        <View key={i} style={styles.check} testID="roma-check">
          <Text style={dsText.caption}>{checkLabel(c)}</Text>
          <Text style={dsText.cardTitle}>{c.verdict}</Text>
          {c.caveat ? <Text style={styles.muted}>{c.caveat}</Text> : null}
          {c.comparison ? (
            <View style={styles.rows} accessibilityLabel="The goal as it is and with the change">
              {c.comparison.rows.map((row) => (
                <View key={row.label} style={styles.compareRow}>
                  <Text style={styles.muted}>{row.label}</Text>
                  <View style={styles.compareValues}>
                    <Text style={dsText.body}>
                      <Text style={dsText.caption}>{c.comparison?.before}: </Text>
                      {row.before}
                    </Text>
                    <Text style={styles.strongBody}>
                      <Text style={dsText.caption}>{c.comparison?.after}: </Text>
                      {row.after}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
          {c.lines?.map((line) => (
            <Text key={line} style={dsText.body}>
              {line}
            </Text>
          ))}
          {c.web ? (
            <View style={styles.webVerdict}>
              <Text style={dsText.caption}>{c.web.webOnly ? "Web estimates only, no basis in your records" : "With web estimates, not your records"}</Text>
              <Text style={dsText.body}>{c.web.summary}</Text>
            </View>
          ) : null}
        </View>
      ))}
      {verdict ? (
        <Text style={dsText.cardTitle} testID="roma-verdict" accessibilityRole="header">
          {bold(verdict)}
        </Text>
      ) : null}
      {rest ? <Text style={dsText.body}>{bold(rest)}</Text> : null}
      {answer.tax ? <TaxCard tax={answer.tax} /> : null}
      {answer.figures.length > 0 ? <FiguresTable figures={answer.figures} /> : null}
      {answer.checks?.map((c, i) =>
        c.assumptions.length > 0 ? (
          <View key={`a${i}`} style={styles.box}>
            <Text style={dsText.caption}>Assumptions{answer.checks && answer.checks.length > 1 ? ` · ${c.goal}` : ""}</Text>
            {c.assumptions.map((a) => (
              <Text key={a} style={dsText.body}>
                {`• ${a}`}
              </Text>
            ))}
          </View>
        ) : null,
      )}
      {answer.citations && answer.citations.length > 0 ? <Sources citations={answer.citations} /> : null}
      {answer.web ? <WebEstimates web={answer.web} /> : null}
      {answer.webNotices?.map((n) => <FormMessage key={n} tone="info" message={n} />)}
    </View>
  );
}

/** The working table: each figure the answer used, as the route formatted it. */
function FiguresTable({ figures }: { figures: Answer["figures"] }) {
  return (
    <View style={styles.table} testID="roma-table" accessibilityLabel="Figures from your records">
      <View style={[styles.tableRow, styles.tableHead]}>
        <Text style={[dsText.caption, styles.flex]}>Figure</Text>
        <Text style={dsText.caption}>Value</Text>
      </View>
      {figures.map((f, i) => (
        <View key={i} style={[styles.tableRow, i > 0 && styles.rowLine]} accessible accessibilityLabel={`${f.label}: ${f.value}`}>
          <Text style={[styles.muted, styles.flex]}>{f.label}</Text>
          <Text style={styles.value}>{f.value}</Text>
        </View>
      ))}
    </View>
  );
}

function TaxCard({ tax }: { tax: NonNullable<Answer["tax"]> }) {
  return (
    <View style={styles.check} accessibilityLabel="Tax estimate">
      <Text style={dsText.caption}>Tax estimate · Tax year {tax.taxYear}</Text>
      <Text style={dsText.cardTitle}>{bold(tax.comparison)}</Text>
      {tax.regimes.map((r) => (
        <View key={r.title} style={styles.table}>
          <View style={[styles.tableRow, styles.tableHead]}>
            <Text style={dsText.caption}>{r.title}</Text>
          </View>
          {r.rows.map((row, i) => (
            <View key={i} style={[styles.tableRow, styles.rowLine]}>
              <Text style={[row.total ? styles.strongBody : styles.muted, styles.flex]}>{row.label}</Text>
              <Text style={styles.value}>{row.value}</Text>
            </View>
          ))}
        </View>
      ))}
      <Text style={dsText.caption}>Assumptions</Text>
      {tax.assumptions.map((a) => (
        <Text key={a} style={dsText.body}>{`• ${a}`}</Text>
      ))}
      <Text style={dsText.caption}>Rates from the knowledge base: {tax.sources.join("; ")}.</Text>
      {tax.outOfDate ? <FormMessage tone="info" message={`This estimate is for FY ${tax.taxYear}, which has ended. It may be out of date.`} /> : null}
    </View>
  );
}

/** Knowledge base passages, numbered as in the answer; each opens to the passage itself. */
function Sources({ citations }: { citations: NonNullable<Answer["citations"]> }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <View style={styles.box} accessibilityLabel="Sources from the knowledge base">
      <Text style={dsText.caption}>From the knowledge base</Text>
      {citations.map((c) => {
        const expanded = open === c.n;
        const Icon = expanded ? ChevronUp : ChevronDown;
        return (
          <View key={c.n} style={styles.source}>
            <Pressable
              accessibilityRole="button"
              aria-expanded={expanded}
              onPress={() => setOpen(expanded ? null : c.n)}
              style={({ pressed }) => [styles.sourceHead, pressed && styles.pressed]}
            >
              <Text style={[dsText.body, styles.flex]}>
                <Text style={styles.strong}>[{c.n}]</Text> {c.title}
                <Text style={styles.muted}>{` · ${c.source}${c.financialYear ? ` · For FY ${c.financialYear}` : ""}`}</Text>
              </Text>
              <Icon size={18} color={mobile.colors.muted} />
            </Pressable>
            {expanded ? (
              <View style={styles.stack}>
                <Text style={dsText.caption}>{c.passages.length === 1 ? "The passage Roma used" : "The passages Roma used"}</Text>
                {c.passages.map((p, j) => (
                  <Text key={j} style={[dsText.body, styles.quote]}>
                    {p}
                  </Text>
                ))}
                {c.linkPending ? <Text style={dsText.caption}>Link pending the publisher’s permission.</Text> : null}
                {c.url ? <Button label="Read more at the source" variant="secondary" size="small" onPress={() => void WebBrowser.openBrowserAsync(c.url ?? "")} /> : null}
              </View>
            ) : null}
            {c.outOfDate ? <FormMessage tone="info" message={`[${c.n}] is for FY ${c.financialYear}, which has ended. It may be out of date.`} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function WebEstimates({ web }: { web: NonNullable<Answer["web"]> }) {
  return (
    <View style={[styles.box, styles.dashed]} accessibilityLabel="Web estimates">
      <Text style={dsText.caption}>Web estimates. Check the source.</Text>
      {web.figures.map((f, i) => (
        <View key={i} style={styles.tableRow}>
          <Text style={[styles.muted, styles.flex]}>
            {f.label} ·{" "}
            <Text style={styles.link} accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(f.url)}>
              {f.site}
            </Text>
          </Text>
          <Text style={styles.value}>{webPrice(f)}</Text>
        </View>
      ))}
      {web.totals.map((t) => (
        <View key={t.currency} style={[styles.tableRow, styles.rowLine]}>
          <Text style={[styles.muted, styles.flex]}>
            Web total, {t.costLines.join(", ")} only
            {web.trip ? ` · ${web.trip.nights} ${web.trip.nights === 1 ? "night" : "nights"}, ${web.trip.travellers} ${web.trip.travellers === 1 ? "traveller" : "travellers"}` : ""}
          </Text>
          <Text style={styles.value}>{webTotal(t)}</Text>
        </View>
      ))}
      <Text style={dsText.caption}>Prices as the sites show them, in their own currency, not converted. They can change; check the source before you rely on them.</Text>
    </View>
  );
}

/** A plan's summary card; "Open the plan" shows it in the plan sheet. */
function PlanAnswer({ answer, today }: { answer: Answer; today: string }) {
  const router = useRouter();
  const parsed = checkedPlanSchema.safeParse(answer.plan);
  const messageId = answer.planLink?.messageId ?? null;
  const goal = usePlanGoal(messageId, answer.planLink?.goal ?? null);
  if (!parsed.success) return <PlanOnWeb conversationId={answer.conversationId} />;
  const plan = parsed.data;
  return (
    <PlanSummary
      plan={plan}
      goal={goal}
      onOpen={() => {
        showPlan({ plan, messageId, madeOn: today, goal: answer.planLink?.goal ?? null, conversationId: answer.conversationId });
        router.push("/sheets/roma-plan");
      }}
    />
  );
}

function PlanOnWeb({ conversationId }: { conversationId: string | null }) {
  return (
    <View style={styles.check}>
      <Text style={dsText.cardTitle}>Roma made a plan</Text>
      <Text style={dsText.body}>This plan opens on the web.</Text>
      <Button
        label="Open on the web"
        variant="secondary"
        size="small"
        onPress={() => void WebBrowser.openBrowserAsync(romaWebUrl(conversationId ? `/roma?c=${conversationId}` : "/roma"))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  stack: { gap: spacing[2] },
  mark: { borderRadius: mobile.radius.tileSm, backgroundColor: mobile.colors.lime, alignItems: "center", justifyContent: "center" },
  strong: { fontFamily: fontFamily.bodyBold },
  strongBody: { ...dsText.body, fontFamily: fontFamily.bodySemibold },
  muted: { ...dsText.body, color: mobile.colors.muted },
  bubble: { alignSelf: "flex-end", maxWidth: "85%", backgroundColor: mobile.colors.forest, borderRadius: mobile.radius.tile, paddingHorizontal: spacing[4], paddingVertical: spacing[3] },
  bubbleText: { ...dsText.body, color: mobile.colors.onForest },
  reply: { flexDirection: "row", gap: spacing[3], alignItems: "flex-start" },
  replyBody: { flex: 1, minWidth: 0, gap: spacing[3] },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  check: { gap: spacing[2], backgroundColor: mobile.colors.surface, borderWidth: 1, borderColor: mobile.colors.line, borderLeftWidth: 4, borderLeftColor: mobile.colors.forest, borderRadius: mobile.radius.tileSm, padding: spacing[3] },
  rows: { gap: spacing[1] },
  compareRow: { gap: 2, paddingVertical: spacing[1], borderTopWidth: 1, borderTopColor: mobile.colors.line },
  compareValues: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: spacing[3] },
  webVerdict: { borderTopWidth: 1, borderStyle: "dashed", borderTopColor: mobile.colors.line, paddingTop: spacing[2], gap: 2 },
  box: { gap: spacing[2], borderWidth: 1, borderColor: mobile.colors.line, borderRadius: mobile.radius.tileSm, padding: spacing[3], backgroundColor: mobile.colors.surface },
  dashed: { borderStyle: "dashed" },
  table: { borderWidth: 1, borderColor: mobile.colors.line, borderRadius: mobile.radius.tileSm, overflow: "hidden", backgroundColor: mobile.colors.surface },
  tableHead: { backgroundColor: mobile.colors.canvas },
  tableRow: { flexDirection: "row", alignItems: "baseline", gap: spacing[3], paddingHorizontal: spacing[3], paddingVertical: spacing[2] },
  rowLine: { borderTopWidth: 1, borderTopColor: mobile.colors.line },
  value: { ...dsText.body, fontFamily: fontFamily.bodySemibold, textAlign: "right", fontVariant: ["tabular-nums"] },
  source: { gap: spacing[2], borderWidth: 1, borderColor: mobile.colors.line, borderRadius: mobile.radius.tileSm, backgroundColor: mobile.colors.canvas, padding: spacing[3] },
  sourceHead: { flexDirection: "row", gap: spacing[2], alignItems: "flex-start", minHeight: 44 },
  quote: { borderLeftWidth: 2, borderLeftColor: mobile.colors.line, paddingLeft: spacing[3] },
  link: { color: mobile.colors.ink, textDecorationLine: "underline" },
});
