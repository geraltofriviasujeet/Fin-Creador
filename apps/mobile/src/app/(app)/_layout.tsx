import { type Href, Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import { appOpenStamp, noteAppOpen } from "@fin-creador/api";
import { RemindersIntro } from "@/components/reminders-intro";
import { Tutorial } from "@/components/tutorial";
import { APP_PLATFORM, APP_VERSION } from "@/lib/app-info";
import { notedOn } from "@/lib/app-open-memory";
import { useAuth } from "@/lib/auth";
import { IncomeDataProvider } from "@/lib/income-store";
import { setUpNotifications } from "@/lib/reminders-store";
import { readSettingsSignal } from "@/lib/settings-signal";
import { getSupabase } from "@/lib/supabase";
import { markTutorialSeen, tutorialSeen } from "@/lib/tutorial-store";
import { TransactionsProvider } from "@/lib/transactions-store";
import { colors, fontFamily } from "@/theme";

// Add / edit sheets (design-spec §5–6), set in one place. iOS: the standard modal card
// (slides up, swipe down to dismiss). Android: full-screen modal. Native "formSheet" was
// tried first but rendered empty on both platforms in device tests (its flex: 1 content
// got no height). Native headers are hidden, so each sheet draws its own title row.
const SHEET = {
  presentation: (Platform.OS === "android" ? "fullScreenModal" : "modal") as "fullScreenModal" | "modal",
  headerShown: false,
  contentStyle: { backgroundColor: colors.surface },
};

// Add (Sprint 13b): a full-screen modal on both platforms; it draws its own header and safe areas.
const ADD = { presentation: "fullScreenModal" as const, headerShown: false, contentStyle: { backgroundColor: colors.canvas } };

export const unstable_settings = { anchor: "(tabs)" };

/**
 * The first-time tutorial (14.0c): over Home after a user's first sign-in on this device, until
 * they finish or skip it. "Show me" closes it and opens that screen. Seen is kept per user.
 */
function FirstTimeTutorial({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const auth = useAuth();
  const router = useRouter();
  const userId = auth.status === "signedIn" ? auth.session.user.id : null;
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!userId || Platform.OS === "web") return; // phone only (Expo web runs the E2E)
    let active = true;
    void tutorialSeen(userId).then((seen) => {
      if (!active) return;
      setShow(!seen);
      onOpenChange(!seen);
    });
    return () => {
      active = false;
    };
  }, [userId, onOpenChange]);

  const close = useCallback(() => {
    setShow(false);
    onOpenChange(false);
    if (userId) void markTutorialSeen(userId);
  }, [userId, onOpenChange]);
  const showMe = useCallback(
    (href: Href) => {
      close();
      router.push(href);
    },
    [close, router],
  );

  if (!show) return null;
  return (
    <View style={StyleSheet.absoluteFill}>
      <Tutorial onClose={close} onShowMe={showMe} />
    </View>
  );
}


/**
 * Usage signal (14.0e): the app was opened today, on start and on each return to the
 * foreground, at most once a day from this run. The database keeps one row per day per person
 * per platform and records only the platform and version, and (15a-2c) whether app lock and
 * reminders are on. Not on Expo web (the mobile E2E).
 */
function useAppOpen() {
  const auth = useAuth();
  const userId = auth.status === "signedIn" ? auth.session.user.id : null;
  useEffect(() => {
    if (!userId || Platform.OS === "web") return;
    const note = () => {
      const today = appOpenStamp(APP_VERSION);
      if (notedOn.get(userId) === today) return;
      notedOn.set(userId, today);
      void readSettingsSignal(userId)
        .then((settings) => noteAppOpen(getSupabase(), { platform: APP_PLATFORM, appVersion: APP_VERSION }, settings ?? undefined))
        .then((ok) => {
          if (!ok) notedOn.delete(userId);
        });
    };
    note();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") note();
    });
    return () => sub.remove();
  }, [userId]);
}

/** The tutorial, then (once, on Home) the reminders' explanation screen (14.7). */
function FirstTimeScreens() {
  const auth = useAuth();
  const userId = auth.status === "signedIn" ? auth.session.user.id : null;
  // False until the tutorial's seen flag is read: the explanation never shows before or under it.
  const [tutorialDone, setTutorialDone] = useState(false);
  const onOpenChange = useCallback((open: boolean) => setTutorialDone(!open), []);
  useEffect(() => setUpNotifications(), []);
  return (
    <>
      <FirstTimeTutorial onOpenChange={onOpenChange} />
      <RemindersIntro userId={userId} tutorialDone={tutorialDone} />
    </>
  );
}

export default function AppLayout() {
  useAppOpen();
  return (
    <IncomeDataProvider>
    <TransactionsProvider>
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: colors.canvas },
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fontFamily.heading, color: colors.ink },
        headerShadowVisible: false,
        headerBackButtonDisplayMode: "minimal",
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="settings" options={{ title: "Settings" }} />
      <Stack.Screen name="income" options={{ title: "Income" }} />
      <Stack.Screen name="recurring" options={{ title: "Recurring" }} />
      <Stack.Screen name="budgets" options={{ title: "Budgets" }} />
      <Stack.Screen name="goals" options={{ title: "Goals" }} />
      <Stack.Screen name="loans" options={{ title: "Loans & liabilities" }} />
      <Stack.Screen name="net-worth" options={{ title: "Net worth" }} />
      <Stack.Screen name="loan" options={{ title: "Loan" }} />
      <Stack.Screen name="investments" options={{ title: "Investments" }} />
      <Stack.Screen name="add" options={ADD} />
      <Stack.Screen name="sheets/entry" options={SHEET} />
      <Stack.Screen name="sheets/recurring-rule" options={SHEET} />
      <Stack.Screen name="sheets/recurring-skip" options={SHEET} />
      <Stack.Screen name="sheets/account" options={SHEET} />
      <Stack.Screen name="sheets/source" options={SHEET} />
      <Stack.Screen name="sheets/entries" options={SHEET} />
      <Stack.Screen name="sheets/archived" options={SHEET} />
      <Stack.Screen name="sheets/cash" options={SHEET} />
      <Stack.Screen name="sheets/spend-limit" options={SHEET} />
      <Stack.Screen name="sheets/feedback" options={SHEET} />
      <Stack.Screen name="sheets/delete-account" options={SHEET} />
      <Stack.Screen name="sheets/roma-rating" options={SHEET} />
      <Stack.Screen name="sheets/budget" options={SHEET} />
      <Stack.Screen name="sheets/goal" options={SHEET} />
      <Stack.Screen name="sheets/roma-plan" options={SHEET} />
      <Stack.Screen name="sheets/loan" options={SHEET} />
      <Stack.Screen name="sheets/loan-pay" options={SHEET} />
      <Stack.Screen name="sheets/lent" options={SHEET} />
      <Stack.Screen name="sheets/card" options={SHEET} />
      <Stack.Screen name="sheets/borrowing" options={SHEET} />
      <Stack.Screen name="sheets/statutory" options={SHEET} />
      <Stack.Screen name="sheets/holding" options={SHEET} />
      <Stack.Screen name="sheets/sell" options={SHEET} />
      <Stack.Screen name="sheets/deposit" options={SHEET} />
      <Stack.Screen name="sheets/sip" options={SHEET} />
      <Stack.Screen name="tutorial" options={ADD} />
    </Stack>
    <FirstTimeScreens />
    </TransactionsProvider>
    </IncomeDataProvider>
  );
}
