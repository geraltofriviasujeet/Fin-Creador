import { StatusBar } from "expo-status-bar";
import { LockKeyhole } from "lucide-react-native";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, type AppStateStatus, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { introPending, onIntroDone } from "@/components/intro-timing";
import { LogoMark } from "@/components/logo";
import { type AppLockSettings, APP_LOCK_TEXT, claimColdStart, lockOnReturn, mayBeColdStart, noteFirstUser } from "@/lib/app-lock";
import { authenticate, deviceUnlock, readAppLock, writeAppLock } from "@/lib/app-lock-store";
import { useAuth } from "@/lib/auth";
import { signOut } from "@/lib/auth-actions";
import { confirmSignOut } from "@/lib/confirm-sign-out";
import { TOUCH_TARGET, colors, fontFamily, fontSize, spacing } from "@/theme";

// App lock (14.5, phone only; off by default). When on, FinCreador asks for the phone's own
// check (Face ID / fingerprint, the phone's passcode as the fallback) on a cold start with a
// stored session, and on return from the background after the chosen time (Immediately, 1 min,
// 5 min). While it is on, a cover hides the app in the app switcher. Never a permanent lock-out:
// Unlock can be tried again and again, Sign out is always there (sign in again to get back in),
// and a phone with no screen lock left opens without asking (whoever removed it owns the phone).
// A fresh sign-in in this run doesn't lock: the person has just proved who they are.

type AppLockContext = {
  /** Null while the setting is read, or when signed out / on the web build. */
  settings: AppLockSettings | null;
  /** Saves the setting; the caller has already asked the phone's check where needed. */
  save: (next: AppLockSettings) => Promise<boolean>;
  /** The phone's check, without the return from it counting as a trip to the background. */
  check: (promptMessage: string) => Promise<boolean>;
};

const Ctx = createContext<AppLockContext>({ settings: null, save: async () => false, check: async () => false });

export const useAppLock = () => useContext(Ctx);

const SUPPORTED = Platform.OS === "ios" || Platform.OS === "android";

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const userId = auth.status === "signedIn" ? auth.session.user.id : null;

  // Kept per user, so a sign-out or another account never sees the last one's state.
  const [stored, setStored] = useState<{ userId: string; settings: AppLockSettings } | null>(null);
  const settings = userId && stored?.userId === userId ? stored.settings : null;
  const [lockedFor, setLockedFor] = useState<string | null>(null);
  const locked = userId !== null && lockedFor === userId;
  const [appState, setAppState] = useState<AppStateStatus>(() => (AppState.currentState === "background" || AppState.currentState === "inactive" ? AppState.currentState : "active"));
  const [introDone, setIntroDone] = useState(() => !introPending());

  const settingsRef = useRef(settings);
  const lockedRef = useRef(locked);
  const userRef = useRef(userId);
  useEffect(() => {
    settingsRef.current = settings;
    lockedRef.current = locked;
    userRef.current = userId;
  }, [settings, locked, userId]);
  const checking = useRef(false);
  const [checkingNow, setCheckingNow] = useState(false);
  const backgroundAt = useRef<number | null>(null);

  useEffect(() => (introDone ? undefined : onIntroDone(() => setIntroDone(true))), [introDone]);

  useEffect(() => {
    if (auth.status !== "loading") noteFirstUser(userId);
  }, [auth.status, userId]);

  // Read the setting for whoever is signed in; signed out means no lock.
  useEffect(() => {
    backgroundAt.current = null;
    if (!userId || !SUPPORTED) return;
    let active = true;
    void readAppLock(userId).then((s) => {
      if (!active) return;
      setStored({ userId, settings: s });
      if (claimColdStart(userId) && s.enabled) setLockedFor(userId);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!SUPPORTED) return;
    const sub = AppState.addEventListener("change", (next) => {
      setAppState(next);
      // The phone's own check (Android's passcode screen) can send the app to the background.
      if (checking.current) return;
      if (next === "background") {
        if (!lockedRef.current) backgroundAt.current = Date.now();
      } else if (next === "active") {
        const s = settingsRef.current;
        if (s && lockOnReturn(s, backgroundAt.current, Date.now())) setLockedFor(userRef.current);
        backgroundAt.current = null;
      }
    });
    return () => sub.remove();
  }, []);

  const check = useCallback(async (promptMessage: string) => {
    checking.current = true;
    setCheckingNow(true);
    try {
      return await authenticate(promptMessage);
    } finally {
      checking.current = false;
      setCheckingNow(false);
      backgroundAt.current = null;
    }
  }, []);

  const save = useCallback(
    async (next: AppLockSettings) => {
      if (!userId || !(await writeAppLock(userId, next))) return false;
      setStored({ userId, settings: next });
      return true;
    },
    [userId],
  );

  const value = useMemo(() => ({ settings, save, check }), [settings, save, check]);

  // Before the setting is read on a cold start, cover the app in case it is on.
  const waiting = userId !== null && SUPPORTED && settings === null && mayBeColdStart(userId);
  // The phone's own check makes the app inactive too; that isn't the app switcher.
  const privacy = settings?.enabled === true && appState !== "active" && !checkingNow;
  const cover = locked || waiting || privacy;

  return (
    <Ctx.Provider value={value}>
      {children}
      {cover ? (
        <LockCover introDone={introDone}>
          {locked ? <LockScreen active={appState === "active" && introDone} check={check} onUnlocked={() => setLockedFor(null)} /> : null}
        </LockCover>
      ) : null}
    </Ctx.Provider>
  );
}

/**
 * During the cold-start intro the cover sits under it as a plain view (no sheets are open yet);
 * after that it is a Modal, so it also covers sheets presented natively above the app.
 */
function LockCover({ introDone, children }: { introDone: boolean; children: React.ReactNode }) {
  const body = (
    <View style={[StyleSheet.absoluteFill, styles.cover]} testID="app-lock-cover">
      <StatusBar style="light" />
      {children ?? <LogoMark size={72} />}
    </View>
  );
  if (!introDone) return body;
  return (
    <Modal visible transparent={false} animationType="none" statusBarTranslucent presentationStyle="fullScreen" onRequestClose={() => undefined}>
      {body}
    </Modal>
  );
}

function LockScreen({ active, check, onUnlocked }: { active: boolean; check: (p: string) => Promise<boolean>; onUnlocked: () => void }) {
  const [method, setMethod] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);

  const unlock = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      const device = await deviceUnlock();
      setMethod(device.method);
      // No screen lock left on the phone: the check can't be made, so don't trap anyone.
      if (!device.secured || (await check("Unlock FinCreador"))) onUnlocked();
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [check, onUnlocked]);

  useEffect(() => {
    void deviceUnlock().then((d) => setMethod(d.method));
  }, []);

  // Ask once by itself when the screen is in front; after that, the button.
  useEffect(() => {
    if (!active || asked.current) return;
    asked.current = true;
    void unlock();
  }, [active, unlock]);

  return (
    <View style={styles.screen} accessibilityViewIsModal>
      <LogoMark size={72} />
      <Text style={styles.title} accessibilityRole="header">
        {APP_LOCK_TEXT.lockedTitle}
      </Text>
      {failed ? <Text style={styles.help}>Not unlocked. Try again.</Text> : null}
      <View style={styles.actions}>
        <Button label={APP_LOCK_TEXT.unlock(method ?? "passcode")} variant="brand" icon={LockKeyhole} loading={busy} fullWidth onPress={() => void unlock()} />
        <Pressable
          accessibilityRole="button"
          onPress={() => confirmSignOut(() => void signOut())}
          disabled={busy}
          hitSlop={8}
          style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
        >
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
        <Text style={styles.help}>{APP_LOCK_TEXT.lockedHelp}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { backgroundColor: colors.nav, alignItems: "center", justifyContent: "center", zIndex: 9 },
  screen: { alignSelf: "stretch", alignItems: "center", gap: spacing[4], paddingHorizontal: spacing[8] },
  title: { fontFamily: fontFamily.heading, fontSize: fontSize.xl, color: colors.navText, textAlign: "center", marginTop: spacing[2] },
  help: { fontFamily: fontFamily.body, fontSize: fontSize.sm, color: colors.navMuted, textAlign: "center" },
  actions: { alignSelf: "stretch", alignItems: "center", gap: spacing[2], marginTop: spacing[4] },
  signOut: { minHeight: TOUCH_TARGET, justifyContent: "center", paddingHorizontal: spacing[4] },
  signOutText: { fontFamily: fontFamily.bodySemibold, fontSize: fontSize.base, color: colors.navText, textDecorationLine: "underline" },
  pressed: { opacity: 0.6 },
});
