import { rateRomaAnswer, romaThumbTap } from "@fin-creador/api";
import type { RomaRating } from "@fin-creador/schemas";
import { useRouter } from "expo-router";
import { ThumbsDown, ThumbsUp } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { NETWORK_ERROR } from "@/lib/income-store";
import { getSupabase } from "@/lib/supabase";
import { colors, dsText, mobile, spacing } from "@/theme";

// 👍 / 👎 under a Roma answer on the phone (14.0d), as on the web
// (apps/web/components/roma/rate-answer.tsx). A tap saves at once (romaThumbTap); 👎 also opens
// the roma-rating sheet for a reason, a comment and sharing (off by default).

export function RateAnswer({ messageId, initial }: { messageId: string; initial: RomaRating | null }) {
  const router = useRouter();
  const [rating, setRating] = useState<RomaRating | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function tap(tapped: RomaRating) {
    const next = romaThumbTap(rating, tapped);
    if (next.openDetails) router.push({ pathname: "/sheets/roma-rating", params: { id: messageId } });
    if (!next.save) return;
    const was = rating;
    setRating(next.save);
    setError(null);
    setBusy(true);
    try {
      const result = await rateRomaAnswer(getSupabase(), { messageId, rating: next.save });
      if (!result.ok) {
        setRating(was);
        setError(result.message);
      }
    } catch {
      setRating(was);
      setError(NETWORK_ERROR);
    } finally {
      setBusy(false);
    }
  }

  const thumb = (value: RomaRating, label: string, Icon: typeof ThumbsUp) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: rating === value, disabled: busy }}
      disabled={busy}
      onPress={() => void tap(value)}
      style={[styles.thumb, rating === value && styles.chosen]}
    >
      <Icon size={18} color={rating === value ? mobile.colors.ink : mobile.colors.muted} fill={rating === value ? mobile.colors.lime : "transparent"} />
    </Pressable>
  );

  return (
    <View style={styles.row}>
      {thumb("up", "Good answer", ThumbsUp)}
      {thumb("down", "Not a good answer", ThumbsDown)}
      {rating && !error ? <Text style={dsText.caption}>Thanks for rating.</Text> : null}
      {error ? (
        <Text style={[dsText.caption, styles.error]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing[1] },
  thumb: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  chosen: { backgroundColor: mobile.colors.canvas },
  error: { color: colors.danger },
});
