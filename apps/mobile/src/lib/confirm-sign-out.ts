import { Alert, Platform } from "react-native";
import { SIGN_OUT_CONFIRM } from "@fin-creador/api";

type Deps = {
  os: string;
  alert: (title: string, message: string | undefined, buttons: { text: string; style?: "cancel" | "destructive"; onPress?: () => void }[]) => void;
  confirm: (message: string) => boolean;
};

const defaults = (): Deps => ({
  os: Platform.OS,
  alert: (title, message, buttons) => Alert.alert(title, message, buttons, { cancelable: true }),
  confirm: (message) => window.confirm(message),
});

/**
 * Sign out asks first (14.4): "Sign out of FinCreador?" with Cancel and Sign out. Cancel (or
 * tapping outside on Android) only closes it; `onConfirm` runs on Sign out alone. On the web
 * build (react-native-web has no Alert) it is the browser's confirm.
 */
export function confirmSignOut(onConfirm: () => void, deps: Deps = defaults()): void {
  if (deps.os === "web") {
    if (deps.confirm(SIGN_OUT_CONFIRM.title)) onConfirm();
    return;
  }
  deps.alert(SIGN_OUT_CONFIRM.title, undefined, [
    { text: SIGN_OUT_CONFIRM.cancel, style: "cancel" },
    { text: SIGN_OUT_CONFIRM.confirm, style: "destructive", onPress: onConfirm },
  ]);
}
