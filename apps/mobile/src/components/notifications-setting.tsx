import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Platform, StyleSheet, Switch, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { Card, CardDescription, CardTitle } from "@/components/card";
import { FormMessage } from "@/components/form-message";
import { useAuth } from "@/lib/auth";
import { REMINDER_TEXT, type ReminderSettings, type ReminderType } from "@/lib/reminders";
import {
  type PermissionState,
  askNotificationPermission,
  notificationPermission,
  readReminderMemory,
  resyncRemindersSoon,
  updateReminderMemory,
} from "@/lib/reminders-store";
import { colors, dsText, spacing } from "@/theme";

// Settings → Notifications (14.7, phone only): one switch per reminder type, all on by default.
// Kept on this phone. With notifications off for the app, says so and offers to turn them on
// (the phone's prompt, or its settings once it won't ask again).

export function NotificationsSettingCard() {
  const auth = useAuth();
  const userId = auth.status === "signedIn" ? auth.session.user.id : null;
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (userId) void readReminderMemory(userId).then((m) => setSettings(m.settings));
  }, [userId]);

  // Again on return from the phone's settings.
  const checkPermission = useCallback(() => void notificationPermission().then(setPermission), []);
  useFocusEffect(checkPermission);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && checkPermission());
    return () => sub.remove();
  }, [checkPermission]);

  if (Platform.OS === "web" || !userId) return null;

  async function toggle(type: ReminderType, on: boolean) {
    if (!settings || !userId) return;
    const next = { ...settings, [type]: on };
    setSettings(next);
    setError(false);
    const ok = await updateReminderMemory(userId, (m) => ({ ...m, settings: { ...m.settings, [type]: on } }));
    if (!ok) {
      setSettings(settings);
      setError(true);
      return;
    }
    resyncRemindersSoon(userId);
  }

  async function turnOn() {
    if (!userId) return;
    const p = await askNotificationPermission();
    setPermission(p);
    if (p.status === "granted") resyncRemindersSoon(userId);
  }

  const off = permission !== null && permission.status !== "granted";
  return (
    <Card style={styles.card}>
      <View testID="settings-notifications">
        <CardTitle>{REMINDER_TEXT.settingsTitle}</CardTitle>
        <CardDescription>{REMINDER_TEXT.settingsDescription}</CardDescription>
      </View>
      {settings === null ? (
        <View style={styles.loading} accessibilityLabel="Loading your notification settings">
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : (
        <>
          {off ? (
            <>
              <FormMessage tone="error" message={REMINDER_TEXT.off} />
              <Button
                label={permission.canAskAgain ? REMINDER_TEXT.turnOn : REMINDER_TEXT.openSettings}
                variant="secondary"
                onPress={() => void turnOn()}
              />
            </>
          ) : null}
          {error ? <FormMessage tone="error" message={REMINDER_TEXT.failed} /> : null}
          {REMINDER_TEXT.types.map((t) => (
            <View key={t.type} style={styles.row}>
              <View style={styles.label}>
                <Text style={dsText.bodyStrong} nativeID={`reminder-${t.type}`}>
                  {t.title}
                </Text>
                <Text style={[dsText.body, styles.muted]}>{t.subtitle}</Text>
              </View>
              <Switch
                accessibilityLabel={t.title}
                accessibilityLabelledBy={`reminder-${t.type}`}
                value={settings[t.type]}
                onValueChange={(v) => void toggle(t.type, v)}
                trackColor={{ false: colors.line, true: colors.accentDeep }}
                thumbColor={colors.surface}
                ios_backgroundColor={colors.line}
              />
            </View>
          ))}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing[4] },
  loading: { paddingVertical: spacing[6], alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: 44 },
  label: { flex: 1, gap: 2 },
  muted: { color: colors.muted },
});
