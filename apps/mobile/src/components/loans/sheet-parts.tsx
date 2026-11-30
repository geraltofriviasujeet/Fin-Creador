import { type WriteResult, newRequestKey } from "@fin-creador/api";
import { useRouter } from "expo-router";
import { RotateCw } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { NETWORK_ERROR } from "@/lib/income-store";
import type { LoadedState } from "@/lib/use-loaded";
import { useSave } from "@/lib/use-save";
import { colors, mobile, radius, spacing, text } from "@/theme";

// Pieces shared by the card, borrowing and statutory sheets (13c PR 5).

export const failed = (): WriteResult => ({ status: "error", message: NETWORK_ERROR });
export const NO_ACCOUNTS = "Add a bank, cash or other account on the Income screen first.";
export const FAR_DATE = "2199-12-31";
export const PAST_DATE = "2000-01-01";

/** Loading, or the load failed with Try again. */
export function SheetLoading<T>({ state, refresh, what }: { state: LoadedState<T>; refresh: () => Promise<void>; what: string }) {
  if (state.status === "loading") {
    return (
      <View style={styles.center} accessibilityLabel={`Loading ${what}`} accessibilityState={{ busy: true }}>
        <ActivityIndicator color={colors.ink} />
      </View>
    );
  }
  return (
    <View style={styles.gap}>
      <FormMessage
        tone="error"
        message={state.status === "offline" ? `We couldn't load ${what}. Check your connection and try again.` : `We couldn't load ${what}. Please try again.`}
      />
      <Button label="Try again" variant="secondary" icon={RotateCw} onPress={() => void refresh()} />
    </View>
  );
}

/** A confirm: the consequence in words, then the action. One request key per opened sheet. */
export function Confirm({ body, label, pending, write }: { body: string; label: string; pending: string; write: (key: string) => Promise<WriteResult> }) {
  const router = useRouter();
  const [key] = useState(newRequestKey);
  const { save, busy, formError } = useSave();
  return (
    <View style={styles.gap}>
      <Text style={text.body}>{body}</Text>
      {formError ? <FormMessage tone="error" message={formError} /> : null}
      <Button label={busy ? pending : label} fullWidth loading={busy} onPress={() => void save(() => write(key).catch(failed))} />
      <Button label="Cancel" variant="secondary" fullWidth disabled={busy} onPress={() => router.back()} />
    </View>
  );
}

/** A labelled switch (the web's checkbox). */
export function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <Text style={text.body}>{label}</Text>
        {hint ? <Text style={text.caption}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: colors.ink, false: colors.lineStrong }} thumbColor={colors.surface} />
    </View>
  );
}

/** One choice of a few, as full-width radio rows (long labels wrap; a segmented row would cut them). */
export function Choice<T extends string>({ label, options, value, onChange, error }: { label: string; options: readonly { value: T; label: string }[]; value: string; onChange: (v: T) => void; error?: string }) {
  return (
    <View style={styles.choice}>
      <Text style={text.label}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choice}>
        {options.map((o) => {
          const selected = value === o.value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityLabel={o.label}
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              onPress={() => onChange(o.value)}
              style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && styles.optionPressed]}
            >
              <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.dot} /> : null}</View>
              <Text style={[text.body, styles.flex]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <FormMessage tone="error" message={error} /> : null}
    </View>
  );
}

export const sheetStyles = StyleSheet.create({
  gap: { gap: spacing[4] },
  row: { flexDirection: "row", gap: spacing[3] },
  flex: { flex: 1 },
});

const styles = StyleSheet.create({
  center: { paddingVertical: spacing[10], alignItems: "center" },
  gap: { gap: spacing[4] },
  flex: { flex: 1 },
  switchRow: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: 44 },
  choice: { gap: spacing[2] },
  option: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: 48, paddingHorizontal: spacing[3], paddingVertical: spacing[2], borderRadius: radius.control, borderWidth: 1, borderColor: colors.lineStrong },
  optionSelected: { borderColor: mobile.colors.forest, borderWidth: 2 },
  optionPressed: { backgroundColor: colors.canvas },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.lineStrong, alignItems: "center", justifyContent: "center" },
  radioOn: { borderColor: mobile.colors.forest },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: mobile.colors.forest },
});
