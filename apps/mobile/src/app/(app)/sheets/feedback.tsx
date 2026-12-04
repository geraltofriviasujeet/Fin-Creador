import { FEEDBACK_THANKS, type WriteResult, charCount, sendFeedback, toggleStar } from "@fin-creador/api";
import { FEEDBACK_KIND_OPTIONS, FEEDBACK_MAX_CHARS, type FeedbackKind, feedbackFormSchema, firstFieldErrors } from "@fin-creador/schemas";
import { useRouter } from "expo-router";
import { Star } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { Chip } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { Sheet } from "@/components/income/sheet";
import { TextField } from "@/components/text-field";
import { APP_PLATFORM, APP_VERSION } from "@/lib/app-info";
import { NETWORK_ERROR } from "@/lib/income-store";
import { getSupabase } from "@/lib/supabase";
import { explainFailure } from "@/lib/use-save";
import { colors, mobile, spacing, text } from "@/theme";

// Settings → Send feedback on the phone (14.0d). Same fields and wording as the web
// (apps/web/components/settings/feedback-form.tsx): what it is about, optional 1–5 stars, a
// message, Send, then a short thank-you. A failed send keeps everything typed.

export default function FeedbackSheet() {
  const router = useRouter();
  const [kind, setKind] = useState<FeedbackKind | "">("");
  const [rating, setRating] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setFormError(null);
    const values = { kind, rating, message };
    const checked = feedbackFormSchema.safeParse(values);
    if (!checked.success) {
      setErrors(firstFieldErrors(checked.error));
      return;
    }
    setErrors({});
    setBusy(true);
    let result: WriteResult;
    try {
      result = await explainFailure(await sendFeedback(getSupabase(), values, { platform: APP_PLATFORM, appVersion: APP_VERSION }));
    } catch {
      result = { status: "error", message: NETWORK_ERROR };
    } finally {
      setBusy(false);
    }
    if (result.status === "success") {
      setSent(true);
      return;
    }
    setFormError(result.message);
    setErrors(result.fieldErrors ?? {});
  }

  if (sent) {
    return (
      <Sheet eyebrow="Settings" title="Send feedback">
        <View style={styles.gap}>
          <FormMessage tone="success" message={FEEDBACK_THANKS} />
          <Button label="Done" fullWidth onPress={() => router.back()} />
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet eyebrow="Settings" title="Send feedback">
      <View style={styles.gap}>
        <Text style={text.bodySmall}>Found a bug or have an idea? It goes straight to the person building FinCreador.</Text>
        {formError ? <FormMessage tone="error" message={formError} /> : null}
        <View style={styles.field}>
          <Text style={text.label}>What is it about?</Text>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="What is it about?">
            {FEEDBACK_KIND_OPTIONS.map((o) => (
              <Chip key={o.value} label={o.label} selected={kind === o.value} onPress={() => setKind(o.value)} />
            ))}
          </View>
          {errors.kind ? <Text style={styles.error}>{errors.kind}</Text> : null}
        </View>
        <View style={styles.field}>
          <Text style={text.label}>How do you like FinCreador? (optional)</Text>
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map((n) => {
              const on = rating !== "" && n <= Number(rating);
              return (
                <Pressable
                  key={n}
                  accessibilityRole="radio"
                  accessibilityLabel={`${n} star${n === 1 ? "" : "s"}`}
                  accessibilityState={{ checked: rating === String(n) }}
                  onPress={() => setRating(toggleStar(rating, n))}
                  style={styles.star}
                >
                  <Star size={28} color={on ? mobile.colors.forest : mobile.colors.muted} fill={on ? mobile.colors.lime : "transparent"} />
                </Pressable>
              );
            })}
          </View>
        </View>
        <TextField
          label="Your message"
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={FEEDBACK_MAX_CHARS}
          error={errors.message}
          hint={`${charCount(message, FEEDBACK_MAX_CHARS)}. Please leave out account numbers and passwords.`}
          numberOfLines={4}
        />
        <Button label={busy ? "Sending…" : "Send"} fullWidth loading={busy} onPress={() => void submit()} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing[4] },
  field: { gap: spacing[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  stars: { flexDirection: "row", gap: spacing[1] },
  star: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  error: { ...text.caption, color: colors.danger },
});
