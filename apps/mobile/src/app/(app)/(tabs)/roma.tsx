import { ROMA_DATA_NOTICE, detectPlan, logClientError, romaFailureToLog } from "@fin-creador/api";
import { localDateInTimeZone } from "@fin-creador/domain";
import { MAX_QUESTION_CHARS, type PlanRequest, type RomaChatAnswer, type RomaStatus } from "@fin-creador/schemas";
import { useFocusEffect, useRouter } from "expo-router";
import type { RomaConversationSummary } from "@fin-creador/api";
import { ArrowUp, CloudOff, History, MessageSquarePlus, Sparkles } from "lucide-react-native";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from "react-native";
import { Text, TextInput } from "@/components/app-text";
import { Button, Chip, EmptyState, OfflineBanner, RAISED_ADD_OVERLAP } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { KeyboardAvoider } from "@/components/keyboard-avoider";
import { QuestionBubble, RomaAnswer, RomaMark } from "@/components/roma/answer";
import { RomaHistorySheet } from "@/components/roma/history-sheet";
import { PlanIntake } from "@/components/roma/plan-intake";
import { BellAndSettings, HeaderIconButton, TabHeader } from "@/components/tab-header";
import { APP_PLATFORM, APP_VERSION } from "@/lib/app-info";
import { signOut } from "@/lib/auth-actions";
import { loadProfile } from "@/lib/profile";
import { askRoma, readRomaStatus } from "@/lib/roma-client";
import { romaDeps } from "@/lib/roma-data";
import { takeRomaHandOver } from "@/lib/roma-handover";
import { openRomaConversation } from "@/lib/roma-history";
import { takePickedModel } from "@/lib/roma-plan-handover";
import { getSupabase } from "@/lib/supabase";
import { type RomaProblem, lookupsText, problemFor, romaFollowUps } from "@/lib/roma-text";
import { dsText, fontFamily, mobile, spacing } from "@/theme";

// Roma on the phone (Sprint 13d PR 3; design-spec §5 Roma). The header is Activity's and Plan's
// (title, bell, Settings; no app top bar), with History, and New chat once there is one. Each visit reads GET /api/ai/status
// (the person's opt-in, the server's switch, web lookups left); off, the tab explains Roma and
// where to turn her on. On, one question at a time goes to POST /api/ai/chat with the session's
// bearer token (lib/roma-client.ts: one session refresh on a 401, 65 s timeout). Answers show
// the verdict first, the working table, tags and follow-up chips; every failure keeps the
// question in the box. Offline, Send is off and the tab says so. History (13d PR 4) lists past
// conversations from Supabase (RLS); opening one shows its questions and answers' text, and a
// new question continues it. The chat keeps the newest answer and the chips above the composer.
// 13d PR 5: "Turn on in Settings" opens the phone's Settings; a goal's Ask Roma hands over a
// question (lib/roma-handover.ts) that fills the box in a new chat and waits for Send, never sent;
// Home's hands over "", which clears the box.
// 13d PR 6: a question that asks for a trip or purchase plan opens the plan intake (questions
// written in code, each skippable) instead of being sent, as on the web; "Make the plan" sends the
// question with the plan. A plan answer shows its summary card and opens in the plan sheet, with
// "Add to my goals". A shortlist's "Pick this model" comes back here and makes that model's plan.

type Turn = { id: string; question: string; answer: RomaChatAnswer };

/** The profile's currency and time zone, for the intake's amounts and months; India-first until read. */
type Region = { currency: string; timeZone: string };
const DEFAULT_REGION: Region = { currency: "INR", timeZone: "Asia/Kolkata" };

type Load =
  | { kind: "loading" }
  | { kind: "ok"; status: RomaStatus }
  | { kind: "offline" }
  | { kind: "signed_out" }
  | { kind: "error" };

let turnSeq = 0;

export default function RomaScreen() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState(false);
  // The answer as Roma writes it (14.8a): checked sentences only, replaced by the answer when it comes.
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<RomaProblem | null>(null);
  const [offline, setOffline] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  const [intake, setIntake] = useState<{ question: string; draft: PlanRequest } | null>(null);
  const [region, setRegion] = useState<Region>(DEFAULT_REGION);
  const today = localDateInTimeZone(new Date(), region.timeZone);
  const scroll = useRef<ScrollViewInstance>(null);
  const busy = useRef(false);
  const router = useRouter();
  // Keep the end of the chat in view after a question, an answer or an opened conversation, until
  // the person scrolls; the scroll follows the content's size, so the chips are measured first.
  const followEnd = useRef(false);
  const toEnd = useCallback(() => {
    followEnd.current = true;
    requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
  }, []);

  const readStatus = useCallback(async () => {
    const outcome = await readRomaStatus(romaDeps());
    if (outcome.kind === "ok") {
      setOffline(false);
      setLoad({ kind: "ok", status: outcome.status });
    } else if (outcome.kind === "offline") {
      setOffline(true);
      // A chat already on screen stays; only a first load shows the offline state.
      setLoad((l) => (l.kind === "ok" ? l : { kind: "offline" }));
    } else if (outcome.kind === "signed_out") {
      setLoad({ kind: "signed_out" });
    } else {
      setLoad((l) => (l.kind === "ok" ? l : { kind: "error" }));
    }
  }, []);


  useEffect(() => {
    let live = true;
    void loadProfile().then((r) => {
      if (live && r.ok) setRegion({ currency: r.values.currency || DEFAULT_REGION.currency, timeZone: r.values.timeZone || DEFAULT_REGION.timeZone });
    });
    return () => {
      live = false;
    };
  }, []);

  // Each visit reads the status again (Roma may have been turned on in Settings meanwhile).
  // A question handed over by a goal (or a clear from Home) is filled in, never sent, as on the
  // web; not while a question is out (its answer would land in the new chat).
  useFocusEffect(
    useCallback(() => {
      void readStatus();
      if (busy.current) return;
      // A shortlist's "Pick this model" (the plan sheet): that model's plan, sent at once as on the web.
      const picked = takePickedModel();
      if (picked) {
        void sendRef.current(picked.words, picked.plan);
        return;
      }
      const handed = takeRomaHandOver();
      if (handed === null) return;
      const q = handed.trim().slice(0, MAX_QUESTION_CHARS);
      if (q) {
        // A new chat: a goal's question shouldn't continue whatever conversation was open.
        setTurns([]);
        setConversationId(null);
        setProblem(null);
        setIntake(null);
      }
      setQuestion(q);
    }, [readStatus]),
  );

  /** The composer's Send: a plan question opens the intake first; nothing is sent until it is done. */
  function ask(text: string) {
    const q = text.trim();
    if (!q || busy.current || offline) return;
    const draft = detectPlan(q, today);
    if (draft) {
      setProblem(null);
      setIntake({ question: q, draft });
      toEnd();
      return;
    }
    void send(q);
  }

  async function send(text: string, plan?: PlanRequest) {
    const q = text.trim();
    if (!q || busy.current || offline) return;
    busy.current = true;
    setPending(true);
    setProblem(null);
    setQuestion(q);
    toEnd();
    try {
      setDraft("");
      const outcome = await askRoma({ question: q, conversationId, ...(plan ? { plan } : {}) }, romaDeps(), setDraft);
      if (outcome.kind === "answer") {
        setTurns((t) => [...t, { id: `t${++turnSeq}`, question: q, answer: outcome.answer }]);
        setQuestion("");
        setIntake(null);
        if (outcome.answer.saved && outcome.answer.conversationId) setConversationId(outcome.answer.conversationId);
        toEnd();
        return;
      }
      // A failed request is logged by its code only (14.0e): never the question.
      const failure = romaFailureToLog(outcome.kind, outcome.kind === "refused" ? outcome.code : undefined);
      if (failure) void logClientError(getSupabase(), { platform: APP_PLATFORM, appVersion: APP_VERSION }, "roma", failure);
      if (outcome.kind === "offline") setOffline(true);
      if (outcome.kind === "refused" && outcome.code === "conversation_missing") setConversationId(null);
      // Roma turned off (by the person on the web, or the server's switch): show why, from the status.
      if (outcome.kind === "refused" && (outcome.code === "not_enabled" || outcome.code === "off")) {
        setLoad((l) => (l.kind === "ok" ? { kind: "ok", status: { ...l.status, enabled: outcome.code === "not_enabled" ? false : l.status.enabled, available: outcome.code === "off" ? false : l.status.available } } : l));
      }
      setProblem(problemFor(outcome));
    } finally {
      busy.current = false;
      setPending(false);
      setDraft("");
    }
  }

  // The focus callback is made once; it sends through the latest send (this conversation, offline or not).
  const sendRef = useRef(send);
  sendRef.current = send;

  function startNew() {
    setTurns([]);
    setConversationId(null);
    setProblem(null);
    setIntake(null);
  }

  async function openConversation(c: RomaConversationSummary) {
    setHistoryOpen(false);
    if (busy.current) return;
    busy.current = true;
    setOpening(true);
    setProblem(null);
    try {
      const stored = await openRomaConversation(c.id);
      if (stored === "error") return setProblem({ tone: "error", message: "We couldn't open that conversation. Check your connection and try again." });
      if (stored === null) return setProblem({ tone: "info", message: "That conversation was deleted." });
      setTurns(stored.map((t) => ({ id: t.id, question: t.question, answer: t.answer })));
      setIntake(null);
      setConversationId(c.id);
      setQuestion("");
      toEnd();
    } finally {
      busy.current = false;
      setOpening(false);
    }
  }

  function deleted(id: string | null) {
    // The open conversation is gone: a new question starts a new one.
    if (id === null || id === conversationId) startNew();
  }

  const chatReady = load.kind === "ok" && load.status.enabled && load.status.available;

  const header = (
    <TabHeader title="Roma">
      {turns.length > 0 && chatReady ? <HeaderIconButton icon={MessageSquarePlus} label="New chat" onPress={startNew} /> : null}
      {chatReady ? <HeaderIconButton icon={History} label="History" onPress={() => setHistoryOpen(true)} /> : null}
      <BellAndSettings />
    </TabHeader>
  );

  let body: ReactNode;
  if (load.kind === "loading") {
    body = (
      <View style={styles.center} accessibilityLiveRegion="polite">
        <ActivityIndicator color={mobile.colors.ink} />
        <Text style={dsText.caption}>Loading Roma…</Text>
      </View>
    );
  } else if (load.kind === "offline") {
    body = (
      <Centered>
        <EmptyState icon={CloudOff} title="You're offline" body="Roma will load when your phone is back online." action={{ label: "Try again", onPress: () => void readStatus() }} />
      </Centered>
    );
  } else if (load.kind === "signed_out") {
    body = (
      <Centered>
        <EmptyState icon={Sparkles} title="You've been signed out" body="Sign in again to ask Roma." action={{ label: "Sign in again", onPress: () => void signOut() }} />
      </Centered>
    );
  } else if (load.kind === "error") {
    body = (
      <Centered>
        <EmptyState icon={Sparkles} title="Roma couldn't load" body="Something went wrong on our side. Try again in a moment." action={{ label: "Try again", onPress: () => void readStatus() }} />
      </Centered>
    );
  } else if (!load.status.enabled) {
    body = <OffState onSettings={() => router.push("/settings")} />;
  } else if (!load.status.available) {
    body = (
      <Centered>
        <EmptyState icon={Sparkles} title="Roma is off right now" body="She isn't available at the moment. Try again later." action={{ label: "Try again", onPress: () => void readStatus() }} />
      </Centered>
    );
  } else {
    const lookups = lookupsText(load.status.lookups);
    const chips = romaFollowUps(turns.map((t) => t.question));
    const canSend = !pending && !offline && question.trim() !== "";
    body = (
      <KeyboardAvoider style={styles.flex}>
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.chat}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={() => {
            if (followEnd.current) scroll.current?.scrollToEnd({ animated: true });
          }}
          onScrollBeginDrag={() => {
            followEnd.current = false;
          }}
          testID="roma-chat"
        >
          {opening ? (
            <View style={styles.thinking} accessibilityLiveRegion="polite">
              <ActivityIndicator color={mobile.colors.ink} />
              <Text style={dsText.body}>Opening the conversation…</Text>
            </View>
          ) : turns.length === 0 ? (
            <View style={styles.opening}>
              <RomaMark size={44} />
              <Text style={dsText.cardTitle}>I’m Roma, your Intelligent Finance Agent. What do you want to know?</Text>
              <Text style={styles.muted}>Roma answers from your own records and says when she can’t see something.</Text>
            </View>
          ) : (
            <View style={styles.turns} accessibilityLabel="Roma's answers">
              {turns.map((t) => (
                <View key={t.id} style={styles.turn}>
                  <QuestionBubble text={t.question} />
                  <RomaAnswer answer={t.answer} today={today} />
                </View>
              ))}
            </View>
          )}
          {intake ? (
            <PlanIntake
              key={intake.question}
              question={intake.question}
              draft={intake.draft}
              today={today}
              currency={region.currency}
              lookups={load.status.lookups}
              pending={pending}
              onPlan={(plan) => void send(intake.question, plan)}
              onAsk={() => {
                const q = intake.question;
                setIntake(null);
                void send(q);
              }}
              onCancel={() => setIntake(null)}
            />
          ) : null}
          {pending ? (
            <View style={styles.pending}>
              <View style={styles.thinking} accessibilityLiveRegion="polite" accessible accessibilityLabel="Roma is thinking…">
                <RomaMark />
                <ActivityIndicator color={mobile.colors.ink} />
                <Text style={dsText.body}>Roma is thinking…</Text>
              </View>
              {draft ? (
                <Text style={dsText.body} testID="roma-draft">
                  {draft}
                </Text>
              ) : null}
            </View>
          ) : chips.length > 0 && !intake ? (
            <View style={styles.chips} accessibilityLabel={turns.length === 0 ? "Try asking" : "Ask next"}>
              <Text style={dsText.caption}>{turns.length === 0 ? "Try asking" : "Ask next"}</Text>
              <View style={styles.chipRow}>
                {chips.map((c) => (
                  <Chip key={c} label={c} disabled={offline} onPress={() => void send(c)} />
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
        <View style={styles.composer}>
          {offline ? (
            <View style={styles.stack}>
              <OfflineBanner detail="Send is off until your phone is back online." />
              <Button label="Try again" variant="secondary" size="small" onPress={() => void readStatus()} />
            </View>
          ) : null}
          {problem ? (
            <View style={styles.stack}>
              <FormMessage tone={problem.tone} message={problem.message} />
              {problem.signIn ? <Button label="Sign in again" variant="secondary" size="small" onPress={() => void signOut()} /> : null}
            </View>
          ) : null}
          {lookups ? (
            <Text style={dsText.caption} testID="roma-lookups">
              {lookups}
            </Text>
          ) : null}
          <View style={styles.inputRow}>
            <TextInput
              accessibilityLabel="Your question"
              value={question}
              onChangeText={setQuestion}
              placeholder="What did I spend last month?"
              placeholderTextColor={mobile.colors.mutedSubtle}
              maxLength={MAX_QUESTION_CHARS}
              multiline
              editable={!pending}
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: !canSend }}
              disabled={!canSend}
              onPress={() => ask(question)}
              style={({ pressed }) => [styles.send, !canSend && styles.sendOff, pressed && styles.pressed]}
            >
              <ArrowUp size={22} color={canSend ? mobile.colors.lime : mobile.colors.muted} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoider>
    );
  }

  return (
    <View testID="roma-screen" style={styles.page}>
      {header}
      <Text style={[dsText.caption, styles.subtitle]}>Your Intelligent Finance Agent</Text>
      {body}
      {chatReady && historyOpen ? <RomaHistorySheet onClose={() => setHistoryOpen(false)} onOpen={(c) => void openConversation(c)} onDeleted={deleted} /> : null}
    </View>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={styles.centerScroll}>
      <View style={styles.inner}>{children}</View>
    </ScrollView>
  );
}

/** Roma is off for this person: what she does, what she sends, and where to turn her on. */
function OffState({ onSettings }: { onSettings: () => void }) {
  return (
    <ScrollView contentContainerStyle={styles.centerScroll} testID="roma-off">
      <View style={[styles.inner, styles.offCard]}>
        <RomaMark size={48} />
        <Text accessibilityRole="header" style={dsText.cardTitle}>
          Roma is off
        </Text>
        <Text style={dsText.body}>
          Roma answers questions about your money from your own records: what you spent and where, whether you’re on track for a goal, and what a trip or a purchase could
          mean for you. She shows the figures she used, and says when she can’t see something.
        </Text>
        <Text style={styles.muted}>{ROMA_DATA_NOTICE}</Text>
        {/* Coming back to the tab reads the status again (useFocusEffect). */}
        <Button label="Turn on in Settings" fullWidth onPress={onSettings} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: mobile.colors.canvas },
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  stack: { gap: spacing[2] },
  subtitle: { paddingHorizontal: spacing[4], marginTop: -spacing[2], paddingBottom: spacing[2] },
  muted: { ...dsText.body, color: mobile.colors.muted },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing[2] },
  centerScroll: { flexGrow: 1, justifyContent: "center", padding: spacing[4], paddingBottom: RAISED_ADD_OVERLAP + spacing[6] },
  inner: { width: "100%", maxWidth: 560, alignSelf: "center" },
  offCard: { gap: spacing[3], backgroundColor: mobile.colors.surface, borderRadius: mobile.radius.card, borderWidth: 1, borderColor: mobile.colors.line, padding: spacing[5] },
  // Room under the chips, so the last line never sits against the composer.
  chat: { flexGrow: 1, padding: spacing[4], paddingBottom: spacing[6], gap: spacing[4], maxWidth: 560, width: "100%", alignSelf: "center" },
  opening: { gap: spacing[3], paddingTop: spacing[4] },
  turns: { gap: spacing[5] },
  turn: { gap: spacing[3] },
  pending: { gap: spacing[3] },
  thinking: { flexDirection: "row", alignItems: "center", gap: spacing[3] },
  chips: { gap: spacing[2] },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  composer: {
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    // Clear of the tab bar's raised ＋.
    paddingBottom: RAISED_ADD_OVERLAP + spacing[3],
    borderTopWidth: 1,
    borderTopColor: mobile.colors.line,
    backgroundColor: mobile.colors.canvas,
  },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing[2] },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: mobile.colors.lineStrong,
    borderRadius: mobile.radius.tile,
    backgroundColor: mobile.colors.surface,
    paddingHorizontal: spacing[4],
    paddingTop: 12,
    paddingBottom: 12,
    fontFamily: fontFamily.body,
    fontSize: mobile.type.body.size,
    color: mobile.colors.ink,
  },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: mobile.colors.forest },
  sendOff: { backgroundColor: mobile.categoryTints.grey },
});
