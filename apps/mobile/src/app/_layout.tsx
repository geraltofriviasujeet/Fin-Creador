// Per-weight imports so only these seven font files are bundled.
import { DMSans_400Regular } from "@expo-google-fonts/dm-sans/400Regular";
import { DMSans_500Medium } from "@expo-google-fonts/dm-sans/500Medium";
import { DMSans_600SemiBold } from "@expo-google-fonts/dm-sans/600SemiBold";
import { DMSans_700Bold } from "@expo-google-fonts/dm-sans/700Bold";
import { Manrope_400Regular } from "@expo-google-fonts/manrope/400Regular";
import { Manrope_500Medium } from "@expo-google-fonts/manrope/500Medium";
import { Manrope_600SemiBold } from "@expo-google-fonts/manrope/600SemiBold";
import { Manrope_700Bold } from "@expo-google-fonts/manrope/700Bold";
import { Manrope_800ExtraBold } from "@expo-google-fonts/manrope/800ExtraBold";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppLockProvider } from "@/components/app-lock";
import { ConfigError } from "@/components/config-error";
import { Intro } from "@/components/intro";
import { introPending, markIntroDone } from "@/components/intro-timing";
import { ToastProvider } from "@/components/toast";
import { AuthProvider, useAuth } from "@/lib/auth";
import { readPublicEnv } from "@/lib/env";
import { colors } from "@/theme";

void SplashScreen.preventAutoHideAsync();

const hideSplash = () => void SplashScreen.hideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    // 400 and 500 only draw ₹ in DM Sans text on Android (14.1, components/rupee.ts).
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
  });
  const env = readPublicEnv();
  // The animated intro (14.0b): phones only, on a cold start, over the app while it loads.
  const [intro, setIntro] = useState(() => Platform.OS !== "web" && introPending());
  const endIntro = useCallback(() => {
    markIntroDone();
    setIntro(false);
  }, []);

  // If fonts fail to load the app still works with system fonts.
  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style={intro && env.ok ? "light" : "dark"} />
      {env.ok ? (
        <AuthProvider>
          <ToastProvider>
            {/* App lock (14.5): its cover sits over the app and under the cold-start intro. */}
            <AppLockProvider>
              <RootNavigator />
            </AppLockProvider>
            {intro && <IntroOverlay onDone={endIntro} />}
          </ToastProvider>
        </AuthProvider>
      ) : (
        <HideSplash>
          <ConfigError problems={env.problems} />
        </HideSplash>
      )}
    </SafeAreaProvider>
  );
}

function RootNavigator() {
  const auth = useAuth();
  const ready = auth.status !== "loading";
  const signedIn = auth.status === "signedIn";

  useEffect(() => {
    if (ready) hideSplash();
  }, [ready]);

  // Nothing until the stored session is read (the splash stays up on phones), so the guards
  // never flip from signed-out to signed-in under a mounted navigator.
  if (!ready) return null;

  // Protected groups: signed-out users can only reach (auth), signed-in users only (app).
  // Explicit redirects: "/" lives inside (app), and (auth) has no index route, so the
  // router's default fallback ("/(auth)") would land on "Unmatched route".
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Protected guard={signedIn} redirectTo="/sign-in">
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn} redirectTo="/">
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Screen name="auth/callback" />
      {/* Design-system preview (Sprint 12c): development builds only. The screen's code is
          also left out of production bundles; see app/dev/design-system.tsx. */}
      <Stack.Protected guard={__DEV__}>
        <Stack.Screen name="dev/design-system" />
      </Stack.Protected>
    </Stack>
  );
}

/** The intro takes over from the native splash at once (same background), while the session loads underneath. */
function IntroOverlay({ onDone }: { onDone: () => void }) {
  const auth = useAuth();
  return <Intro ready={auth.status !== "loading"} onShown={hideSplash} onDone={onDone} />;
}

function HideSplash({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    hideSplash();
  }, []);
  return children;
}
