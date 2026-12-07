import { usePathname } from "expo-router";
import { Bell, Check } from "lucide-react-native";
import { useEffect, useState } from "react";
import { BackHandler, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { REMINDER_TEXT } from "@/lib/reminders";
import { askNotificationPermission, notificationPermission, readReminderMemory, resyncRemindersSoon, updateReminderMemory } from "@/lib/reminders-store";
import { colors, dsText, fontFamily, mobile, spacing } from "@/theme";

// Reminders' explanation screen (14.7): once per user on this phone, over Home, after the
// tutorial is finished or skipped and only while the phone hasn't been asked yet. The phone's
// own permission prompt comes only after "Turn on reminders". Either answer closes it for good.

export function RemindersIntro({ userId, tutorialDone }: { userId: string | null; tutorialDone: boolean }) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const onHome = pathname === "/";

  useEffect(() => {
    if (!userId || Platform.OS === "web" || !tutorialDone || !onHome) return;
    let active = true;
    void (async () => {
      const [memory, permission] = await Promise.all([readReminderMemory(userId), notificationPermission()]);
      if (active) setShow(!memory.introAnswered && permission.status === "undetermined");
    })();
    return () => {
      active = false;
    };
  }, [userId, tutorialDone, onHome]);

  useEffect(() => {
    if (!show) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      void answer(false);
      return true;
    });
    return () => sub.remove();
  });

  async function answer(yes: boolean) {
    if (!userId) return;
    setBusy(true);
    await updateReminderMemory(userId, (m) => ({ ...m, introAnswered: true }));
    if (yes && (await askNotificationPermission()).status === "granted") resyncRemindersSoon(userId);
    setBusy(false);
    setShow(false);
  }

  if (!show) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.root, { paddingTop: insets.top + spacing[10], paddingBottom: insets.bottom + spacing[5] }]} accessibilityViewIsModal>
      <View style={styles.top}>
        <View style={styles.icon}>
          <Bell size={32} color={colors.ink} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {REMINDER_TEXT.introTitle}
        </Text>
        <Text style={styles.body}>{REMINDER_TEXT.introBody}</Text>
        <View style={styles.points}>
          {REMINDER_TEXT.introPoints.map((p) => (
            <View key={p} style={styles.point}>
              <Check size={18} color={colors.accentDeep} style={styles.check} />
              <Text style={[dsText.body, styles.pointText]}>{p}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.note}>{REMINDER_TEXT.introNote}</Text>
      </View>
      <View style={styles.actions}>
        <Button label={REMINDER_TEXT.introYes} fullWidth loading={busy} onPress={() => void answer(true)} />
        <Button label={REMINDER_TEXT.introNo} variant="secondary" fullWidth disabled={busy} onPress={() => void answer(false)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.canvas, paddingHorizontal: spacing[5], justifyContent: "space-between" },
  top: { gap: spacing[4] },
  icon: { width: 64, height: 64, borderRadius: 32, backgroundColor: mobile.colors.lime, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fontFamily.headingExtraBold, fontSize: mobile.fontSize["2xl"], color: colors.ink },
  body: { ...dsText.body, color: colors.ink },
  points: { gap: spacing[3] },
  point: { flexDirection: "row", alignItems: "flex-start", gap: spacing[3] },
  check: { marginTop: 2 },
  pointText: { flex: 1 },
  note: { ...dsText.body, color: colors.muted },
  actions: { gap: spacing[3] },
});
