import type { AppPlatform } from "@fin-creador/schemas";
import Constants from "expo-constants";
import { Platform } from "react-native";

// Which app this is, for feedback and usage signals (14.0d/e): the platform and the version in
// app.json. Nothing about the person or the device.

export const APP_PLATFORM: AppPlatform = Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";

export const APP_VERSION: string = Constants.expoConfig?.version ?? "unknown";
