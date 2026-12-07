import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, Switch, View } from "react-native";
import { Text } from "@/components/app-text";
import { useAppLock } from "@/components/app-lock";
import { Card, CardDescription, CardTitle } from "@/components/card";
import { FormMessage } from "@/components/form-message";
import { Segmented } from "@/components/segmented";
import { APP_LOCK_TEXT, LOCK_TIMEOUTS, type LockTimeout } from "@/lib/app-lock";
import { deviceUnlock } from "@/lib/app-lock-store";
import { colors, dsText, spacing } from "@/theme";

// Settings → App lock (14.5, phone only; off by default). Turning it on or off asks the phone's
// check first, so someone holding the unlocked phone can't quietly turn it off. Turning it off
// on a phone that no longer has a screen lock doesn't ask (it couldn't).

type Message = { tone: "success" | "error"; text: string };

export function AppLockSettingCard() {
  const lock = useAppLock();
  const [method, setMethod] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  useEffect(() => {
    void deviceUnlock().then((d) => setMethod(d.method));
  }, []);

  if (Platform.OS === "web") return null;
  const settings = lock.settings;

  async function toggle(enabled: boolean) {
    if (!settings) return;
    setBusy(true);
    setMessage(null);
    try {
      const device = await deviceUnlock();
      setMethod(device.method);
      if (enabled && !device.secured) return setMessage({ tone: "error", text: APP_LOCK_TEXT.noScreenLock });
      const ok = !device.secured || (await lock.check(enabled ? "Turn on app lock" : "Turn off app lock"));
      if (!ok || !(await lock.save({ ...settings, enabled }))) return setMessage({ tone: "error", text: APP_LOCK_TEXT.failed });
      setMessage({ tone: "success", text: enabled ? APP_LOCK_TEXT.on : APP_LOCK_TEXT.off });
    } finally {
      setBusy(false);
    }
  }

  async function setTimeoutChoice(timeout: LockTimeout) {
    if (!settings) return;
    setMessage(null);
    if (!(await lock.save({ ...settings, timeout }))) setMessage({ tone: "error", text: APP_LOCK_TEXT.failed });
  }

  return (
    <Card style={styles.card}>
      <View testID="settings-app-lock">
        <CardTitle>{APP_LOCK_TEXT.title}</CardTitle>
        <CardDescription>{APP_LOCK_TEXT.description(method ?? "Face ID, fingerprint")}</CardDescription>
      </View>
      {settings === null ? (
        <View style={styles.loading} accessibilityLabel="Loading your app lock setting">
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : (
        <>
          {message ? <FormMessage tone={message.tone} message={message.text} /> : null}
          <View style={styles.row}>
            <Text style={[dsText.bodyStrong, styles.label]} nativeID="app-lock-label">
              Lock FinCreador
            </Text>
            {busy ? <ActivityIndicator color={colors.ink} /> : null}
            <Switch
              accessibilityLabel="Lock FinCreador"
              accessibilityLabelledBy="app-lock-label"
              value={settings.enabled}
              disabled={busy}
              onValueChange={(v) => void toggle(v)}
              trackColor={{ false: colors.line, true: colors.accentDeep }}
              thumbColor={colors.surface}
              ios_backgroundColor={colors.line}
            />
          </View>
          {settings.enabled ? (
            <View style={styles.card}>
              <Text style={dsText.body}>Lock when I leave the app</Text>
              <Segmented
                label="Lock when I leave the app"
                options={LOCK_TIMEOUTS}
                value={settings.timeout}
                onChange={(t) => void setTimeoutChoice(t)}
              />
            </View>
          ) : null}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing[4] },
  loading: { paddingVertical: spacing[6], alignItems: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: 44 },
  label: { flex: 1 },
});
