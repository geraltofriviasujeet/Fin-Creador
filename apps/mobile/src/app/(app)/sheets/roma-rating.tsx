import { charCount, rateRomaAnswer } from "@fin-creador/api";
import { ROMA_COMMENT_MAX_CHARS, ROMA_DOWN_REASON_OPTIONS, ROMA_SHARE_LABEL, ROMA_SHARE_NOTE, type RomaDownReason } from "@fin-creador/schemas";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Check } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { Chip } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { Sheet } from "@/components/income/sheet";
import { TextField } from "@/components/text-field";
import { useToast } from "@/components/toast";
import { NETWORK_ERROR } from "@/lib/income-store";
import { getSupabase } from "@/lib/supabase";
import { colors, mobile, spacing, text } from "@/theme";

// After 👎 on a Roma answer (14.0d), as the web dialog: a reason, an optional comment and "Share
// this answer with the builder" (off by default). The 👎 itself was saved already; this adds the
// details. Only the message id is passed: the database copies the question and answer itself.

export default function RomaRatingSheet() {
  const router = useRouter();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [reason, setReason] = useState<RomaDownReason | "">("");
  const [comment, setComment] = useState("");
  const [share, setShare] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!id) return;
    setError(null);
    setCommentError(undefined);
    setBusy(true);
    try {
      const result = await rateRomaAnswer(getSupabase(), { messageId: id, rating: "down", reason: reason || null, comment, share });
      if (result.ok) {
        toast.show("Thanks. Your feedback was sent.");
        router.back();
        return;
      }
      if (result.field === "comment") setCommentError(result.message);
      else setError(result.message);
    } catch {
      setError(NETWORK_ERROR);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet eyebrow="Roma" title="What went wrong?">
      <View style={styles.gap}>
        <Text style={text.bodySmall}>Optional. It helps make Roma better.</Text>
        {!id ? <FormMessage tone="error" message="This answer can't be rated. Ask again and rate the new answer." /> : null}
        {error ? <FormMessage tone="error" message={error} /> : null}
        <View style={styles.field}>
          <Text style={text.label}>Reason</Text>
          <View style={styles.chips}>
            {ROMA_DOWN_REASON_OPTIONS.map((o) => (
              <Chip key={o.value} label={o.label} selected={reason === o.value} onPress={() => setReason(reason === o.value ? "" : o.value)} />
            ))}
          </View>
        </View>
        <TextField
          label="Comment (optional)"
          value={comment}
          onChangeText={setComment}
          multiline
          numberOfLines={3}
          maxLength={ROMA_COMMENT_MAX_CHARS}
          error={commentError}
          hint={charCount(comment, ROMA_COMMENT_MAX_CHARS)}
        />
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: share }}
          accessibilityLabel={ROMA_SHARE_LABEL}
          accessibilityHint={ROMA_SHARE_NOTE}
          onPress={() => setShare((s) => !s)}
          style={styles.check}
        >
          <View style={[styles.box, share && styles.boxOn]}>{share ? <Check size={16} color={mobile.colors.onForest} /> : null}</View>
          <View style={styles.checkText}>
            <Text style={text.label}>{ROMA_SHARE_LABEL}</Text>
            <Text style={text.caption}>{ROMA_SHARE_NOTE}</Text>
          </View>
        </Pressable>
        <Button label={busy ? "Sending…" : "Send"} fullWidth loading={busy} disabled={!id} onPress={() => void submit()} />
        <Button label="Skip" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing[4] },
  field: { gap: spacing[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  check: { flexDirection: "row", gap: spacing[3], alignItems: "flex-start", minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.lineStrong, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: mobile.colors.forest, borderColor: mobile.colors.forest },
  checkText: { flex: 1, gap: spacing[1] },
});
