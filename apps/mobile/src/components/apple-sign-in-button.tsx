import * as AppleAuthentication from "expo-apple-authentication";
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import { appleSignInAvailable } from "@/lib/auth-actions";
import { radius } from "@/theme";

// Sign in with Apple (14.3): Apple's own button (Apple's design rules), only on an iPhone or
// iPad that supports it; nothing on Android or Expo web. Same height and corners as our buttons,
// shown beside Google with equal prominence, as App Review guideline 4.8 asks.

export function AppleSignInButton({ kind, busy, disabled, onPress }: { kind: "sign-in" | "sign-up"; busy: boolean; disabled: boolean; onPress: () => void }) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    let live = true;
    void appleSignInAvailable().then((ok) => {
      if (live) setAvailable(ok);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!available) return null;
  return (
    <View style={[styles.wrap, disabled && !busy ? styles.inactive : null]} pointerEvents={disabled ? "none" : "auto"}>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={kind === "sign-up" ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP : AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
        buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={radius.control}
        style={styles.button}
        onPress={onPress}
      />
      {busy ? <ActivityIndicator style={StyleSheet.absoluteFill} color="#FFFFFF" accessibilityLabel="Signing in with Apple" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch" },
  button: { height: 48, width: "100%" },
  inactive: { opacity: 0.6 },
});
