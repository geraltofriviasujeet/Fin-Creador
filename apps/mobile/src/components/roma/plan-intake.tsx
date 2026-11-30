import { type IntakeQuestion, buildPlan, canShortlist, intakeQuestions, lookupsNotice, modelsOf } from "@fin-creador/api";
import { type PlanRequest, type RomaLookupsLeft, tripPlaceScope } from "@fin-creador/schemas";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { SelectField } from "@/components/select-field";
import { TextField } from "@/components/text-field";
import { dsText, fontFamily, mobile, spacing } from "@/theme";

// The plan intake on the phone (13d PR 6), as the web's (apps/web/components/roma/plan-intake.tsx):
// the questions still needed for a plan, written in code (packages/api roma/plan-intake.ts), each
// with Skip. A skipped answer is sent as null and the lines that need it come back as "no
// estimate". Nothing reaches Roma until "Make the plan" is pressed (a plan spends one question
// and its web lookups). A bike or car without a make asks for its main use and budget and gets a
// model shortlist; "I already know the model" asks for the make and model instead. The lookups
// left come with Roma's status (read on each visit): when the plan's can't all run, it says so
// and offers the plan from the records only.

type Props = {
  question: string;
  draft: PlanRequest;
  today: string;
  currency: string;
  /** Web lookups left, from GET /api/ai/status; null when unknown (the intake goes on as before). */
  lookups: RomaLookupsLeft | null;
  pending: boolean;
  onPlan: (plan: PlanRequest) => void;
  /** Send the words as an ordinary question instead. */
  onAsk: () => void;
  onCancel: () => void;
};

export function PlanIntake({ question, draft, today, currency, lookups, pending, onPlan, onAsk, onCancel }: Props) {
  const [knowModel, setKnowModel] = useState(false);
  const [recordsOnly, setRecordsOnly] = useState(false);
  const short = lookupsNotice(lookups, draft);
  const shortlist = canShortlist(draft);
  const questions = intakeQuestions(draft, today, knowModel);
  // A question filled in from what was said starts with that answer, to change or skip.
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries(questions.flatMap((q) => ("initial" in q && q.initial ? [[q.field, q.initial]] : []))),
  );
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [error, setError] = useState<{ field: string; message: string } | null>(null);

  const set = (field: string, value: string) => {
    setAnswers((a) => ({ ...a, [field]: value }));
    setSkipped((s) => {
      const next = new Set(s);
      next.delete(field);
      return next;
    });
  };
  const skip = (field: string) => setSkipped((s) => new Set(s).add(field));

  function submit() {
    const built = buildPlan(draft, answers, skipped, currency, today, knowModel);
    if ("error" in built) return setError({ field: built.field, message: built.error });
    setError(null);
    onPlan(recordsOnly ? { ...built.plan, recordsOnly: true } : built.plan);
  }

  const known = describe(draft);
  return (
    <View style={styles.card} testID="plan-intake" accessibilityLabel="Plan questions">
      <Text style={styles.question}>{question}</Text>
      <Text style={styles.muted}>
        {shortlist && !knowModel
          ? "Roma can suggest models: each with its price and the page it’s listed on, then whether it fits."
          : "Roma can make an itemised plan: each cost with where it came from, then whether it fits."}
        {known ? ` From your question: ${known}.` : ""}
        {questions.length > 0 ? " A few details first. Skip any you don’t know: those costs will show as no estimate." : ""}
      </Text>
      {short && !recordsOnly ? (
        <View style={styles.note} accessibilityRole="summary" testID="plan-lookups-short">
          <Text style={dsText.body}>{short}</Text>
          <Button label="Continue from my records only" onPress={() => setRecordsOnly(true)} />
          <Button label="Cancel" variant="secondary" onPress={onCancel} />
        </View>
      ) : (
        <>
          {recordsOnly ? (
            <View style={styles.note}>
              <Text style={dsText.body}>From your records only: no web lookups will run, so web prices show as no estimate.</Text>
            </View>
          ) : null}
          {shortlist ? (
            <Button
              label={knowModel ? "Suggest models instead" : "I already know the model"}
              variant="secondary"
              size="small"
              accessibilityState={{ selected: knowModel }}
              onPress={() => {
                setKnowModel(!knowModel);
                setError(null);
              }}
            />
          ) : null}
          {questions.map((q) => (
            <IntakeField
              key={q.field}
              q={q}
              value={answers[q.field] ?? ""}
              skipped={skipped.has(q.field)}
              error={error?.field === q.field ? error.message : undefined}
              models={draft.kind === "purchase" && draft.item !== "house" ? modelsOf(draft.item, draft.make ?? answers.make ?? null) : []}
              currency={currency}
              onChange={(v) => set(q.field, v)}
              onSkip={() => skip(q.field)}
            />
          ))}
          {error && !questions.some((q) => q.field === error.field) ? <FormMessage tone="error" message={error.message} /> : null}
          <Text style={dsText.caption}>Web prices are what pages list today, not live fares or bookings. A plan uses up to 8 web lookups from your daily allowance.</Text>
          <Button label={pending ? "Making the plan…" : recordsOnly ? "Make the plan from my records" : "Make the plan"} loading={pending} fullWidth onPress={submit} />
          <Button label="Ask as a question instead" variant="secondary" fullWidth disabled={pending} onPress={onAsk} />
          <Button label="Cancel" variant="secondary" fullWidth disabled={pending} onPress={onCancel} />
        </>
      )}
    </View>
  );
}

function IntakeField({
  q,
  value,
  skipped,
  error,
  models,
  currency,
  onChange,
  onSkip,
}: {
  q: IntakeQuestion;
  value: string;
  skipped: boolean;
  error: string | undefined;
  models: readonly string[];
  currency: string;
  onChange: (v: string) => void;
  onSkip: () => void;
}) {
  const unlisted = (q.field === "destination" || q.field === "origin") && value.trim() !== "" && !tripPlaceScope(value);
  const hint = skipped
    ? q.kind === "month"
      ? q.skipped
      : "Skipped: this shows as no estimate."
    : unlisted
      ? "Not on the app's list, so it can't be priced on the web."
      : "hint" in q
        ? q.hint
        : undefined;
  const shown = skipped ? "" : value;
  let field;
  switch (q.kind) {
    case "text":
      field = <TextField label={q.label} value={shown} onChangeText={onChange} hint={hint} error={error} maxLength={40} autoCorrect={false} />;
      break;
    case "month":
      // Typed as words or digits and read in code (parseMonth), as Safari's text box is on the web.
      field = <TextField label={q.label} value={shown} onChangeText={onChange} hint={hint} error={error} placeholder="e.g. March 2027" autoCorrect={false} />;
      break;
    case "number":
      field = <TextField label={q.label} value={shown} onChangeText={onChange} hint={hint} error={error} keyboardType="number-pad" maxLength={2} />;
      break;
    case "amount":
      field = <TextField label={q.label} value={shown} onChangeText={onChange} hint={hint} error={error} keyboardType="decimal-pad" placeholder={`Amount in ${currency}`} />;
      break;
    case "choice":
      field = <SelectField label={q.label} value={shown} options={[{ value: "", label: "Choose…" }, ...q.options]} onChange={onChange} hint={hint} error={error} searchPlaceholder={`Search ${q.label.toLowerCase()}`} />;
      break;
    case "model":
      field = (
        <SelectField
          label={q.label}
          value={shown}
          options={[{ value: "", label: models.length === 0 ? "Choose the make first" : "Choose…" }, ...models.map((m) => ({ value: m, label: m }))]}
          onChange={onChange}
          hint={hint}
          error={error}
          searchPlaceholder="Search models"
        />
      );
      break;
  }
  return (
    <View style={styles.field}>
      {field}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Skip: ${q.label}`}
        accessibilityState={{ disabled: skipped }}
        disabled={skipped}
        onPress={onSkip}
        hitSlop={8}
        style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
      >
        <Text style={styles.skipText}>{skipped ? "Skipped" : "Skip"}</Text>
      </Pressable>
    </View>
  );
}

/** What the question already said, in a few words (the web's). */
function describe(d: PlanRequest): string {
  if (d.kind === "trip") {
    return [d.destination, d.month, d.nights !== null ? `${d.nights} ${d.nights === 1 ? "night" : "nights"}` : null, d.travellers !== null ? `${d.travellers} ${d.travellers === 1 ? "traveller" : "travellers"}` : null, d.style]
      .filter(Boolean)
      .join(", ");
  }
  return [d.item, d.make, d.model, d.use, d.month].filter(Boolean).join(", ");
}

const styles = StyleSheet.create({
  card: { gap: spacing[3], backgroundColor: mobile.colors.surface, borderWidth: 1, borderColor: mobile.colors.line, borderRadius: mobile.radius.tile, padding: spacing[4] },
  question: { ...dsText.body, fontFamily: fontFamily.bodySemibold },
  muted: { ...dsText.body, color: mobile.colors.muted },
  note: { gap: spacing[2], backgroundColor: mobile.colors.canvas, borderRadius: mobile.radius.tileSm, padding: spacing[3] },
  field: { gap: spacing[1] },
  skip: { alignSelf: "flex-end", minHeight: 32, justifyContent: "center", paddingHorizontal: spacing[2] },
  skipText: { ...dsText.label, textDecorationLine: "underline" },
  pressed: { opacity: 0.6 },
});
