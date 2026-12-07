import AsyncStorage from "@react-native-async-storage/async-storage";
import * as LocalAuthentication from "expo-local-authentication";
import { Platform } from "react-native";
import { type AppLockSettings, APP_LOCK_OFF, appLockKey, parseAppLock, serializeAppLock, unlockMethod } from "./app-lock";

// App lock (14.5): the setting on this device and the phone's own check (Face ID, fingerprint,
// or the phone's passcode as the fallback). FinCreador never sees the passcode or biometrics.

/** The user's app-lock setting on this device; off when it can't be read (never locks anyone out). */
export async function readAppLock(userId: string): Promise<AppLockSettings> {
  try {
    return parseAppLock(await AsyncStorage.getItem(appLockKey(userId)));
  } catch {
    return APP_LOCK_OFF;
  }
}

export async function writeAppLock(userId: string, settings: AppLockSettings): Promise<boolean> {
  try {
    await AsyncStorage.setItem(appLockKey(userId), serializeAppLock(settings));
    return true;
  } catch {
    return false;
  }
}

/** Whether the phone has any screen lock, and how it unlocks, in words. */
export async function deviceUnlock(): Promise<{ secured: boolean; method: string }> {
  try {
    const [level, types] = await Promise.all([
      LocalAuthentication.getEnrolledLevelAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    const T = LocalAuthentication.AuthenticationType;
    const names = types.map((t) => (t === T.FACIAL_RECOGNITION ? "face" : t === T.IRIS ? "iris" : "fingerprint") as "face" | "iris" | "fingerprint");
    const biometric = level >= LocalAuthentication.SecurityLevel.BIOMETRIC_WEAK;
    return { secured: level !== LocalAuthentication.SecurityLevel.NONE, method: biometric ? unlockMethod(Platform.OS, names) : "passcode" };
  } catch {
    return { secured: false, method: "passcode" };
  }
}

/** The phone's check, with its passcode as the fallback. True only when it succeeded. */
export async function authenticate(promptMessage: string): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: "Cancel", disableDeviceFallback: false });
    return result.success;
  } catch {
    return false;
  }
}
