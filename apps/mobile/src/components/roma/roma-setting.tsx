import { PRIVACY_URL, ROMA_DATA_NOTICE, TERMS_URL } from "@fin-creador/api";
import * as WebBrowser from "expo-web-browser";
import { RotateCw } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { Card, CardDescription, CardTitle } from "@/components/card";
import { FormMessage } from "@/components/form-message";
import { TextLink } from "@/components/text-link";
import { type RomaSettingResult, type RomaSettings, loadRomaSettings, setRomaDescriptions, setRomaEnabled } from "@/lib/roma-settings";
import { colors, dsText, spacing } from "@/theme";

// Settings → Roma on the phone (13d PR 5), worded and behaving as the web's Settings card
// (apps/web/components/settings/roma-setting.tsx): what Roma sends, the switch, Terms and
// Privacy, and while she is on, the transaction-descriptions consent. Off by default.

type Message = { tone: "success" | "error"; text: string };

export function RomaSettingCard() {
  const [settings, setSettings] = useState<RomaSettings | null | "loading">("loading");
  const [busy, setBusy] = useState<"enabled" | "descriptions" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  const fetchSettings = useCallback(
    () =>
      loadRomaSettings()
        .catch(() => null)
        .then(setSettings),
    [],
  );
  useEffect(() => {
    void fetchSettings();
  }, [fetchSettings]);
  const retry = () => {
    setSettings("loading");
    void fetchSettings();
  };

  async function change(which: "enabled" | "descriptions", run: () => Promise<RomaSettingResult>) {
    setBusy(which);
    setMessage(null);
    try {
      const result = await run();
      if (result.ok) setSettings(result.settings);
      setMessage({ tone: result.ok ? "success" : "error", text: result.message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card style={styles.card}>
      <View testID="settings-roma">
        <CardTitle>Roma</CardTitle>
        <CardDescription>{ROMA_DATA_NOTICE}</CardDescription>
      </View>
      {settings === "loading" ? (
        <View style={styles.loading} accessibilityLabel="Loading your Roma setting">
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : settings === null ? (
        <View style={styles.card}>
          <FormMessage tone="error" message="We couldn’t load this setting. Check your connection and try again." />
          <Button label="Try again" variant="secondary" icon={RotateCw} onPress={retry} />
        </View>
      ) : (
        <>
          {message ? <FormMessage tone={message.tone} message={message.text} /> : null}
          <Text style={dsText.body}>
            Roma is <Text style={dsText.bodyStrong}>{settings.enabled ? "on" : "off"}</Text>.
          </Text>
          <Button
            label={settings.enabled ? "Turn Roma off" : "Turn Roma on"}
            variant={settings.enabled ? "secondary" : "primary"}
            loading={busy === "enabled"}
            disabled={busy !== null}
            onPress={() => void change("enabled", () => setRomaEnabled(!settings.enabled))}
          />
          <View style={styles.links}>
            <TextLink label="Terms" accessibilityHint="Opens in your browser" onPress={() => void WebBrowser.openBrowserAsync(TERMS_URL)} />
            <Text style={dsText.caption} importantForAccessibility="no" accessibilityElementsHidden>
              ·
            </Text>
            <TextLink label="Privacy Policy" accessibilityHint="Opens in your browser" onPress={() => void WebBrowser.openBrowserAsync(PRIVACY_URL)} />
          </View>
          {settings.enabled ? <Descriptions settings={settings} busy={busy} onChange={(allowed) => void change("descriptions", () => setRomaDescriptions(allowed))} /> : null}
        </>
      )}
    </Card>
  );
}

/** Whether Roma may send transaction descriptions; shown only while she is on. */
function Descriptions({ settings, busy, onChange }: { settings: RomaSettings; busy: "enabled" | "descriptions" | null; onChange: (allowed: boolean) => void }) {
  const allowed = settings.descriptionsOkAt !== null;
  const since = settings.descriptionsOkAt
    ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: settings.timeZone }).format(new Date(settings.descriptionsOkAt))
    : null;
  return (
    <View style={[styles.card, styles.divider]}>
      <Text style={dsText.body}>
        Transaction descriptions: <Text style={dsText.bodyStrong}>{allowed ? "sent" : "not sent"}</Text>
        {since ? ` (allowed on ${since})` : ""}. {allowed ? "Searches send up to 20 matching descriptions." : "Searches answer without them."}
      </Text>
      <Button
        label={allowed ? "Stop sending descriptions" : "Allow descriptions"}
        variant="secondary"
        loading={busy === "descriptions"}
        disabled={busy !== null}
        onPress={() => onChange(!allowed)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing[4] },
  loading: { paddingVertical: spacing[6], alignItems: "center" },
  links: { flexDirection: "row", alignItems: "center", gap: spacing[3] },
  divider: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing[4] },
});
