import {
  LINE_SOURCE,
  PLAN_NOT_LIVE,
  PLAN_REOPENED,
  STATUS_WORDS,
  candidatePrice,
  changeParts,
  isWide,
  lineCaption,
  lineWords,
  noPriceWords,
  planAmount,
  planPrice,
  planVerdictCard,
  recordsLine,
  shortMonth,
  shortlistFigures,
  totalFigure,
} from "@fin-creador/api";
import { formatMoney } from "@fin-creador/domain";
import type { CheckedPlan, PlanCandidate, PlanCandidates, PlanLine, PlanNames, PlanRequest, PlanSignal } from "@fin-creador/schemas";
import * as WebBrowser from "expo-web-browser";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button, Tag } from "@/components/ds";
import { dsText, fontFamily, fontSize, mobile, spacing } from "@/theme";

// A checked plan on the phone (13d PR 6), as the web's (apps/web/components/roma/plan-modal.tsx):
// the summary card in the chat, and the plan itself in a sheet: the verdict card (the records-only
// verdict first, then Roma's verdict in plain words), three figures, ways to make it fit, the cost
// breakdown (each line opens to its prices and pages) or a shortlist, then the data sources.
// Every figure and word is the checked plan's own, written by the shared plan-format.ts; the phone
// works nothing out. Save as PDF stays on the web.

type TagTone = "neutral" | "positive" | "warning" | "caution" | "danger";
const STATUS_TONE: Record<"fits" | "adjust" | "unknown", TagTone> = { fits: "positive", adjust: "danger", unknown: "neutral" };

const open = (url: string) => void WebBrowser.openBrowserAsync(url);
const Link = ({ url, children }: { url: string; children: ReactNode }) => (
  <Text style={styles.link} accessibilityRole="link" onPress={() => open(url)}>
    {children}
  </Text>
);

const singleTotal = (plan: CheckedPlan) => {
  const web = plan.lines.some((l) => l.from === "web");
  const totals = plan.verdicts.totals;
  return totals.length === 1 ? totalFigure(totals[0]!, web) : totals.length > 1 ? { value: totals.map(planAmount).join(" + "), caption: "In more than one currency" } : null;
};

/** A plan's answer in the chat: its status, the headline, the estimated cost and how many lines have an estimate. The detail is in the plan sheet. */
export function PlanSummary({ plan, goal, onOpen }: { plan: CheckedPlan; goal: { name: string } | null; onOpen: () => void }) {
  const card = planVerdictCard(plan);
  const priced = plan.lines.filter((l) => l.from !== "not_estimated");
  const estimated = priced.filter((l) => l.from !== "none").length;
  const total = singleTotal(plan);
  const f = plan.candidates ? shortlistFigures(plan, plan.candidates) : null;
  return (
    <View style={styles.card} testID="plan-summary" accessibilityLabel="Plan summary">
      <View style={styles.headRow}>
        <View style={styles.flex}>
          <Text style={dsText.label}>{plan.kind === "trip" ? "TRAVEL PLAN" : "PURCHASE PLAN"}</Text>
          <Text style={dsText.cardTitle}>{card.headline}</Text>
        </View>
        <Tag label={STATUS_WORDS[card.status]} tone={STATUS_TONE[card.status]} />
      </View>
      {plan.candidates && f ? (
        <View style={styles.stats}>
          <Stat label="Models listed" value={String(plan.candidates.listed.length)} caption={f.range ?? noPriceWords(plan, "None could be confirmed")} />
          <Stat label={f.fitLabel} value={f.fit ?? "No figure"} caption={f.fit ? "At each model's higher price" : f.noFigure} />
        </View>
      ) : (
        <View style={styles.stats}>
          <Stat label="Estimated cost" value={total?.value ?? "No estimate"} caption={total?.caption ?? noPriceWords(plan, "No line could be priced")} />
          <Stat label="Cost lines with an estimate" value={`${estimated} of ${priced.length}`} caption={estimated < priced.length ? "The plan says why for the others" : "Every line has one"} />
        </View>
      )}
      {goal ? (
        <Text style={dsText.body} testID="plan-goal">
          Added to your goals as “{goal.name}”.
        </Text>
      ) : null}
      <Button label="Open the plan" onPress={onOpen} />
    </View>
  );
}

function Stat({ label, value, caption, negative = false }: { label: string; value: string; caption: string; negative?: boolean }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}. ${caption}`}>
      <Text style={dsText.caption}>{label}</Text>
      <Text style={[styles.statValue, negative && styles.negative]}>{value}</Text>
      <Text style={dsText.caption}>{caption}</Text>
    </View>
  );
}

/** The plan, top to bottom, as on the web. `onPickModel`: a shortlist's "Pick this model". */
export function PlanView({ plan, madeOn, reopened = false, onPickModel }: { plan: CheckedPlan; madeOn: string; reopened?: boolean; onPickModel?: (plan: PlanRequest, words: string) => void }) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const { verdicts } = plan;
  const web = plan.lines.some((l) => l.from === "web");
  return (
    <View style={styles.stack} testID="plan-view">
      {reopened ? (
        <View style={styles.note}>
          <Text style={dsText.body}>
            Made on {madeOn}. {PLAN_REOPENED}
          </Text>
        </View>
      ) : null}
      <VerdictCard plan={plan} />
      {plan.candidates ? <ShortlistStats plan={plan} candidates={plan.candidates} /> : <StatCards plan={plan} />}

      {plan.changes.length > 0 ? (
        <Panel title="Ways to make it fit" subtitle="Adjust one or combine several options.">
          {plan.changes.map((c, i) => {
            const { title, detail } = changeParts(c);
            return (
              <View key={title} style={styles.change}>
                <View style={styles.changeNumber} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <Text style={styles.changeNumberText}>{String(i + 1).padStart(2, "0")}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.strongBody}>{title}</Text>
                  {detail ? <Text style={dsText.caption}>{detail}</Text> : null}
                </View>
              </View>
            );
          })}
        </Panel>
      ) : null}

      {plan.candidates ? (
        <Shortlist plan={plan} candidates={plan.candidates} {...(onPickModel ? { onPickModel } : {})} />
      ) : (
        <Panel title="Cost breakdown" subtitle="Estimates are clearly separated from your own records.">
          <View testID="plan-lines">
            {plan.lines.map((l) => (
              <LineRow key={l.line} line={l} plan={plan} />
            ))}
          </View>
          <View style={styles.totals}>
            {verdicts.totals.length === 0 ? (
              <Text style={dsText.body}>
                <Text style={styles.strong}>Total:</Text> no estimate. {noPriceWords(plan, "No line could be priced.")}
              </Text>
            ) : (
              verdicts.totals.map((t) => {
                const total = totalFigure(t, web);
                return (
                  <View key={t.currency}>
                    <View style={styles.row}>
                      <Text style={[styles.strongBody, styles.flex]}>Total{verdicts.totals.length > 1 ? `, in ${t.currency}` : ""}, lines with an estimate only</Text>
                      <Text style={styles.value}>{total.value}</Text>
                    </View>
                    <Text style={dsText.caption}>{total.caption}</Text>
                  </View>
                );
              })
            )}
            {plan.saved ? (
              <View style={styles.row}>
                <Text style={[dsText.body, styles.flex]}>Already saved toward {plan.saved.goal} (your records)</Text>
                <Text style={styles.value}>{formatMoney(plan.saved.minor, { currency: plan.saved.currency })}</Text>
              </View>
            ) : null}
            <View style={styles.note}>
              <Text style={dsText.body}>{PLAN_NOT_LIVE}</Text>
            </View>
          </View>
        </Panel>
      )}

      <View style={styles.panel} accessibilityLabel="Data sources">
        <Pressable
          accessibilityRole="button"
          aria-expanded={sourcesOpen}
          onPress={() => setSourcesOpen(!sourcesOpen)}
          style={({ pressed }) => [styles.disclosure, pressed && styles.pressed]}
        >
          <Text style={[dsText.cardTitle, styles.flex]}>Data sources and assumptions</Text>
          {sourcesOpen ? <ChevronUp size={18} color={mobile.colors.muted} /> : <ChevronDown size={18} color={mobile.colors.muted} />}
        </Pressable>
        {sourcesOpen ? (
          <View style={styles.stack}>
            <Text style={styles.strongBody}>What the plan is for</Text>
            {plan.intake.fields.map((f) => (
              <View key={f.label} style={styles.row}>
                <Text style={[styles.muted, styles.flex]}>{f.label}</Text>
                <Text style={dsText.body}>{f.value ?? "Skipped"}</Text>
              </View>
            ))}
            {plan.assumptions.length > 0 ? (
              <>
                <Text style={styles.strongBody}>Assumptions</Text>
                {plan.assumptions.map((a) => (
                  <Text key={a} style={dsText.body}>{`• ${a}`}</Text>
                ))}
              </>
            ) : null}
            <Text style={styles.strongBody}>Sources</Text>
            {plan.sources.length === 0 ? (
              <Text style={styles.muted}>No web pages were used.</Text>
            ) : (
              plan.sources.map((s, i) => (
                <Text key={s.url} style={dsText.body}>
                  {i + 1}. {s.site}: <Link url={s.url}>{s.url}</Link>
                </Text>
              ))
            )}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <View style={styles.panel} accessibilityLabel={title}>
      <View>
        <Text accessibilityRole="header" style={dsText.cardTitle}>
          {title}
        </Text>
        <Text style={dsText.caption}>{subtitle}</Text>
      </View>
      {children}
    </View>
  );
}

const SIGNAL_WORDS = { yes: "Holds", no: "Doesn't hold", unknown: "Can't say" } as const;

/** The forest card: the records-only verdict first (never changed by web figures), then Roma's verdict in plain words. "How Roma decided" opens the signals. */
function VerdictCard({ plan }: { plan: CheckedPlan }) {
  const [shown, setShown] = useState(false);
  const { records, web, both } = plan.verdicts;
  const card = planVerdictCard(plan);
  return (
    <View style={styles.verdict} accessibilityLabel="Roma's verdict">
      <View style={styles.headRow}>
        <Text style={styles.eyebrowOnForest}>ROMA’S VERDICT</Text>
        <View style={styles.statusOnForest} testID="plan-status">
          <Text style={styles.onForestSmall}>{STATUS_WORDS[card.status]}</Text>
        </View>
      </View>
      <Text style={styles.onForest}>
        <Text style={styles.strong}>From your records:</Text> {recordsLine(records)}
      </Text>
      <Text style={styles.verdictHeadline}>{card.headline}</Text>
      <Text style={styles.onForest}>{card.reason}</Text>
      <Pressable accessibilityRole="button" aria-expanded={shown} onPress={() => setShown(!shown)} style={({ pressed }) => [styles.decided, pressed && styles.pressed]}>
        <Text style={styles.decidedText}>How Roma decided</Text>
        {shown ? <ChevronUp size={16} color={mobile.colors.lime} /> : <ChevronDown size={16} color={mobile.colors.lime} />}
      </Pressable>
      {shown ? (
        <View style={styles.signals}>
          {both ? (
            <>
              <Signal label="Free money by the travel month" signal={both.money} />
              <Signal label="Against your past trip" signal={both.past} />
            </>
          ) : null}
          <Text style={styles.onForest}>
            <Text style={styles.strong}>With web estimates, not your records: </Text>
            {web.summary}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Signal({ label, signal }: { label: string; signal: PlanSignal }) {
  return (
    <View style={styles.signal}>
      <Text style={styles.onForest}>
        <Text style={styles.strong}>{label}</Text> · {SIGNAL_WORDS[signal.met]}
      </Text>
      <Text style={styles.onForest}>{signal.summary}</Text>
    </View>
  );
}

/** Estimated cost, free money by the month, extra saving needed: the projection's own figures, or why there is none. */
function StatCards({ plan }: { plan: CheckedPlan }) {
  const { figures } = plan.verdicts;
  const priced = plan.lines.filter((l) => l.from !== "not_estimated");
  const missing = priced.filter((l) => l.from === "none").length;
  const total = singleTotal(plan);
  const money = (minor: number) => formatMoney(minor, { currency: figures!.currency });
  const noFigure = figures ? (figures.month === null ? "The month was skipped" : "Not enough in your records to say") : "Not worked out for this plan";
  const free = figures?.freeMinor ?? null;
  const extra = figures?.extraMonthlyMinor ?? null;
  return (
    <View style={styles.stack} accessibilityLabel="Plan figures">
      <Stat
        label={plan.kind === "trip" ? "Estimated trip cost" : "Estimated cost"}
        value={total?.value ?? "No estimate"}
        caption={total ? `${total.caption}${missing > 0 ? ` · ${missing} ${missing === 1 ? "line has" : "lines have"} none` : ""}` : noPriceWords(plan, "No line could be priced")}
      />
      <Stat
        label={figures?.month ? `Free money by ${shortMonth(figures.month)}` : "Free money by the month"}
        value={free === null ? "No figure" : money(free)}
        negative={free !== null && free < 0}
        caption={free === null ? noFigure : "After your other goals"}
      />
      <Stat
        label="Extra saving needed"
        value={extra === null ? "No figure" : extra === 0 ? "None" : money(extra)}
        caption={extra === null ? noFigure : extra === 0 ? "It fits at your current rate" : `More a month${figures?.month ? `, to have it by ${shortMonth(figures.month)}` : ""}`}
      />
    </View>
  );
}

const FIT_WORDS = { yes: "Fits", no: "Short", unknown: "Can't say" } as const;
const FIT_TONE: Record<PlanCandidate["fit"]["met"], TagTone> = { yes: "positive", no: "danger", unknown: "neutral" };

function ShortlistStats({ plan, candidates }: { plan: CheckedPlan; candidates: PlanCandidates }) {
  const f = shortlistFigures(plan, candidates);
  return (
    <View style={styles.stack} accessibilityLabel="Shortlist figures">
      <Stat label="Models listed" value={String(candidates.listed.length)} caption={f.range ?? noPriceWords(plan, "None could be confirmed")} />
      <Stat label={f.freeLabel} value={f.free ?? "No figure"} negative={f.negative} caption={f.free ? "After your other goals" : f.noFigure} />
      <Stat label={f.fitLabel} value={f.fit ?? "No figure"} caption={f.fit ? "At each model's higher price" : f.noFigure} />
    </View>
  );
}

/** A model's own plan request: the shortlist's month and trade-in, without its use and budget. */
function withoutShortlist(r: Extract<PlanRequest, { kind: "purchase" }>): Extract<PlanRequest, { kind: "purchase" }> {
  const { use: _use, budgetMinor: _budget, ...rest } = r;
  return rest;
}

function Shortlist({ plan, candidates, onPickModel }: { plan: CheckedPlan; candidates: PlanCandidates; onPickModel?: (plan: PlanRequest, words: string) => void }) {
  const r = plan.intake.request;
  return (
    <Panel title="Models to consider" subtitle="Listed on the pages found, not Roma’s recommendation.">
      {candidates.listed.length === 0 ? (
        <Text style={styles.muted}>{candidates.note}</Text>
      ) : (
        <>
          {candidates.listed.map((c) => (
            <CandidateCard
              key={`${c.make} ${c.model}`}
              c={c}
              {...(onPickModel && r?.kind === "purchase" ? { onPick: () => onPickModel({ ...withoutShortlist(r), make: c.make, model: c.model }, `Plan: buying a ${c.make} ${c.model}`) } : {})}
            />
          ))}
          <Text style={dsText.caption}>{candidates.note}</Text>
        </>
      )}
      <View style={styles.note}>
        <Text style={dsText.body}>Prices are as each page listed them when the plan was made, not quotes. Pick a model for its price and first year’s insurance, checked the usual way.</Text>
      </View>
    </Panel>
  );
}

function CandidateCard({ c, onPick }: { c: PlanCandidate; onPick?: () => void }) {
  const descriptor = [...c.facts, c.exShowroom ? "ex-showroom" : null].filter(Boolean).join(" · ");
  return (
    <View style={styles.candidate} testID="plan-candidate">
      <View style={styles.headRow}>
        <Text style={[dsText.cardTitle, styles.flex]}>
          {c.make} {c.model}
        </Text>
        <Tag label={FIT_WORDS[c.fit.met]} tone={FIT_TONE[c.fit.met]} />
      </View>
      <Text style={styles.strongBody}>{candidatePrice(c)}</Text>
      {descriptor ? <Text style={dsText.caption}>{descriptor}</Text> : null}
      <Text style={dsText.body}>{c.fit.summary}</Text>
      <Text style={dsText.caption}>
        Listed on <Link url={c.url}>{c.site}</Link>, not Roma’s recommendation.
      </Text>
      {onPick ? <Button label="Pick this model" variant="secondary" size="small" onPress={onPick} /> : null}
    </View>
  );
}

const MENTION_WORDS: Partial<Record<PlanLine["line"], string>> = {
  food: "Local dishes mentioned",
  stay: "Also listed, no rate found",
  sightseeing: "Places mentioned",
  shopping: "Known for",
};
const SOURCE_TONE: Record<PlanLine["from"], TagTone> = { web: "neutral", goal: "positive", worked_out: "neutral", none: "neutral", not_estimated: "neutral" };

/** One cost line: name, sub-label, source, amount; it opens to how it was worked out, its prices and pages. A line with no estimate says why without opening. */
function LineRow({ line, plan }: { line: PlanLine; plan: CheckedPlan }) {
  const [shown, setShown] = useState(false);
  const caption = lineCaption(line, plan);
  const unpriced = line.from === "none" || line.from === "not_estimated";
  const amount = line.amounts.length > 0 ? line.amounts.map(planAmount).join(" + ") : line.from === "not_estimated" ? "Not estimated" : "No estimate";
  const names =
    line.line === "transport"
      ? plan.carriers && { heading: "Airlines listed for this route", names: plan.carriers }
      : line.line === "stay"
        ? plan.hotels && { heading: "4- and 5-star hotels and resorts listed", names: plan.hotels }
        : null;
  return (
    <View style={styles.line}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={shown}
        accessibilityLabel={`${lineWords(line.line)}, ${LINE_SOURCE[line.from]}, ${amount}`}
        onPress={() => setShown(!shown)}
        style={({ pressed }) => [styles.lineHead, pressed && styles.pressed]}
      >
        <View style={styles.flex}>
          <Text style={styles.strongBody}>{lineWords(line.line)}</Text>
          {caption ? <Text style={dsText.caption}>{caption}</Text> : null}
          {line.amounts.some(isWide) ? <Text style={styles.strongCaption}>Prices found vary widely; treat this as rough.</Text> : null}
          <View style={styles.tagRow}>
            <Tag label={LINE_SOURCE[line.from]} tone={SOURCE_TONE[line.from]} />
          </View>
        </View>
        <View style={styles.lineRight}>
          <Text style={styles.value}>{amount}</Text>
          {shown ? <ChevronUp size={18} color={mobile.colors.muted} /> : <ChevronDown size={18} color={mobile.colors.muted} />}
        </View>
      </Pressable>
      {unpriced && !shown ? <Text style={styles.muted}>{line.how}</Text> : null}
      {shown ? (
        <View style={styles.lineBody}>
          <Text style={styles.muted}>{line.how}</Text>
          {line.prices.map((p, i) => (
            <Text key={i} style={dsText.body}>
              {p.about ? `${p.about}, ` : ""}
              {planPrice(p)}, listed on <Link url={p.url}>{p.site}</Link>
            </Text>
          ))}
          {line.mentions && line.mentions.length > 0 ? (
            <Text style={dsText.body}>
              <Text style={styles.muted}>{MENTION_WORDS[line.line] ?? "Mentioned"}: </Text>
              {line.mentions.map((m, i) => (
                <Text key={m.name}>
                  {i > 0 ? "; " : ""}
                  {m.name} (<Link url={m.url}>{m.site}</Link>)
                </Text>
              ))}
            </Text>
          ) : null}
          {line.pages.length > 0 ? (
            <Text style={styles.muted}>
              Pages found:{" "}
              {line.pages.map((p, i) => (
                <Text key={p.url}>
                  {i > 0 ? ", " : ""}
                  <Link url={p.url}>{p.site}</Link>
                </Text>
              ))}
            </Text>
          ) : null}
          {names ? <Names heading={names.heading} names={names.names} /> : null}
        </View>
      ) : null}
    </View>
  );
}

function Names({ heading, names }: { heading: string; names: PlanNames }) {
  return (
    <View style={styles.lineBody} accessibilityLabel={heading}>
      <Text style={styles.strongBody}>{heading}</Text>
      {names.listed.map((n) => (
        <Text key={n.name} style={dsText.body}>
          <Text style={styles.strong}>{n.name}</Text>
          {n.stars ? ` · ${n.stars}-star` : ""}
          {n.rate ? ` · ${planPrice(n.rate)}` : ""} · listed on <Link url={n.url}>{n.site}</Link>
        </Text>
      ))}
      <Text style={styles.muted}>{names.note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  stack: { gap: spacing[3] },
  strong: { fontFamily: fontFamily.bodyBold },
  strongBody: { ...dsText.body, fontFamily: fontFamily.bodySemibold },
  strongCaption: { ...dsText.caption, fontFamily: fontFamily.bodySemibold, color: mobile.colors.ink },
  muted: { ...dsText.body, color: mobile.colors.muted },
  link: { color: mobile.colors.ink, textDecorationLine: "underline" },
  card: { gap: spacing[3], backgroundColor: mobile.colors.surface, borderWidth: 1, borderColor: mobile.colors.line, borderLeftWidth: 4, borderLeftColor: mobile.colors.forest, borderRadius: mobile.radius.tileSm, padding: spacing[3] },
  headRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing[2] },
  stats: { gap: spacing[2] },
  stat: { gap: 2, borderWidth: 1, borderColor: mobile.colors.line, borderRadius: mobile.radius.tileSm, padding: spacing[3], backgroundColor: mobile.colors.surface },
  statValue: { fontFamily: fontFamily.heading, fontSize: fontSize.xl, lineHeight: 24, color: mobile.colors.ink, fontVariant: ["tabular-nums"] },
  negative: { color: mobile.colors.danger },
  note: { backgroundColor: mobile.categoryTints.blue, borderRadius: mobile.radius.tileSm, padding: spacing[3] },
  panel: { gap: spacing[3], backgroundColor: mobile.colors.surface, borderWidth: 1, borderColor: mobile.colors.line, borderRadius: mobile.radius.tile, padding: spacing[4] },
  change: { flexDirection: "row", gap: spacing[3], alignItems: "flex-start", borderWidth: 1, borderColor: mobile.colors.line, borderRadius: mobile.radius.tileSm, padding: spacing[3] },
  changeNumber: { width: 32, height: 32, borderRadius: 10, backgroundColor: mobile.categoryTints.mint, alignItems: "center", justifyContent: "center" },
  changeNumberText: { ...dsText.caption, fontFamily: fontFamily.bodySemibold, color: mobile.colors.ink },
  totals: { gap: spacing[2], borderTopWidth: 1, borderTopColor: mobile.colors.line, paddingTop: spacing[3] },
  row: { flexDirection: "row", alignItems: "baseline", gap: spacing[3] },
  value: { ...dsText.body, fontFamily: fontFamily.bodySemibold, textAlign: "right", fontVariant: ["tabular-nums"] },
  disclosure: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: 44 },
  verdict: { gap: spacing[2], backgroundColor: mobile.colors.forest, borderRadius: mobile.radius.tile, padding: spacing[4] },
  eyebrowOnForest: { ...dsText.label, color: mobile.colors.lime, flex: 1 },
  statusOnForest: { borderWidth: 1, borderColor: mobile.colors.onForestMuted, borderRadius: 999, paddingHorizontal: spacing[2], paddingVertical: 2 },
  onForestSmall: { ...dsText.caption, color: mobile.colors.onForest, fontFamily: fontFamily.bodySemibold },
  onForest: { ...dsText.body, color: mobile.colors.onForest },
  verdictHeadline: { fontFamily: fontFamily.heading, fontSize: fontSize.xl, lineHeight: 24, color: mobile.colors.onForest },
  decided: { flexDirection: "row", alignItems: "center", gap: spacing[1], minHeight: 44, alignSelf: "flex-start" },
  decidedText: { ...dsText.caption, color: mobile.colors.lime, fontFamily: fontFamily.bodySemibold },
  signals: { gap: spacing[2], borderTopWidth: 1, borderTopColor: mobile.colors.onForestMuted, paddingTop: spacing[2] },
  signal: { gap: 2 },
  candidate: { gap: spacing[2], borderWidth: 1, borderColor: mobile.colors.line, borderRadius: mobile.radius.tileSm, padding: spacing[3] },
  line: { gap: spacing[1], borderTopWidth: 1, borderTopColor: mobile.colors.line, paddingVertical: spacing[3] },
  lineHead: { flexDirection: "row", gap: spacing[3], alignItems: "flex-start", minHeight: 44 },
  lineRight: { alignItems: "flex-end", gap: spacing[1], maxWidth: "45%" },
  lineBody: { gap: spacing[1] },
  tagRow: { flexDirection: "row", marginTop: spacing[1] },
});
