import { type HomeData, loadHomeData } from "@fin-creador/api";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { AndroidImportance, IosAuthorizationStatus } from "expo-notifications";
import { Linking, Platform } from "react-native";
import { DAILY_TEXT, type Notice, EMPTY_MEMORY, type ReminderMemory, billAndSipReminders, dailyReminders, limitNotice, parseMemory, remindersKey, serializeMemory, shortfallNotice } from "./reminders";
import { getSupabase } from "./supabase";

// Reminders (14.7): local notifications only (expo-notifications; no push server, no FCM/APNs
// keys). Rescheduled from Home's data each time Home loads (app open, return to the
// foreground, every visit) and after each save (lib/use-save.ts), so changed bills and
// recurring items are picked up. Cancelled on sign out and account deletion. Not on Expo web.

const native = Platform.OS !== "web";
const CHANNEL = "reminders";

let setUp = false;

/** The foreground handler (nothing pops up while the app is open) and the Android channel; once per run. */
export function setUpNotifications(): void {
  if (!native || setUp) return;
  setUp = true;
  Notifications.setNotificationHandler({
    // The in-app warning already shows; the notice stays in the notification list for later.
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  if (Platform.OS === "android") {
    void Notifications.setNotificationChannelAsync(CHANNEL, { name: "Reminders", importance: AndroidImportance.DEFAULT }).catch(() => undefined);
  }
}

export async function readReminderMemory(userId: string): Promise<ReminderMemory> {
  try {
    return parseMemory(await AsyncStorage.getItem(remindersKey(userId)));
  } catch {
    return EMPTY_MEMORY;
  }
}

async function writeMemory(userId: string, memory: ReminderMemory): Promise<boolean> {
  try {
    await AsyncStorage.setItem(remindersKey(userId), serializeMemory(memory));
    return true;
  } catch {
    return false;
  }
}

export type PermissionState = { status: "granted" | "undetermined" | "denied"; canAskAgain: boolean };

export async function notificationPermission(): Promise<PermissionState> {
  if (!native) return { status: "denied", canAskAgain: false };
  try {
    const p = await Notifications.getPermissionsAsync();
    const provisional = p.ios?.status === IosAuthorizationStatus.PROVISIONAL;
    return { status: p.granted || provisional ? "granted" : p.status === "undetermined" ? "undetermined" : "denied", canAskAgain: p.canAskAgain };
  } catch {
    return { status: "denied", canAskAgain: false };
  }
}

/** Asks the phone (its own prompt), or opens the phone's settings when it won't ask again. */
export async function askNotificationPermission(): Promise<PermissionState> {
  setUpNotifications();
  const now = await notificationPermission();
  if (now.status === "granted") return now;
  if (!now.canAskAgain) {
    await Linking.openSettings().catch(() => undefined);
    return now;
  }
  try {
    await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowBadge: false, allowSound: true } });
  } catch {
    // Treated as not granted below.
  }
  return notificationPermission();
}

/** Saves one change to this user's memory (settings or the intro's answer), in turn with syncs. */
export function updateReminderMemory(userId: string, change: (m: ReminderMemory) => ReminderMemory): Promise<boolean> {
  return inTurn(async () => writeMemory(userId, change(await readReminderMemory(userId))));
}

let queue: Promise<unknown> = Promise.resolve();
/** One sync or memory write at a time, so a notice is never sent twice and no write is lost. */
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

const present = (n: Notice) =>
  Notifications.scheduleNotificationAsync({ content: { title: n.title, body: n.body }, trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null });

async function sync(userId: string, home: HomeData, now: Date): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if ((await notificationPermission()).status !== "granted") return;
  const memory = await readReminderMemory(userId);
  const { settings } = memory;

  if (settings.bill) {
    // Bills the day before; SIPs (14.8c) on the SIP day.
    for (const r of billAndSipReminders(home.safe.bills, home.sipDays, now, home.timeZone)) {
      await Notifications.scheduleNotificationAsync({
        content: { title: r.title, body: r.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      });
    }
  }

  if (settings.daily) {
    for (const at of dailyReminders(now, home.timeZone, home.loggedToday)) {
      await Notifications.scheduleNotificationAsync({
        content: { title: DAILY_TEXT.title, body: DAILY_TEXT.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
      });
    }
  }

  // Remembered even with the type off, so turning it on later doesn't repeat an old warning.
  const short = shortfallNotice(home.safe.shortAccounts, memory.shortSent);
  if (settings.short && short.notice) await present(short.notice);
  const limit = limitNotice(home.limit, home.today, memory.limitSentOn);
  if (settings.limit && limit) await present(limit);

  const next: ReminderMemory = { ...memory, shortSent: short.sent, limitSentOn: limit && settings.limit ? home.today : memory.limitSentOn };
  if (serializeMemory(next) !== serializeMemory(memory)) await writeMemory(userId, next);
}

/** Reschedules from Home's data just loaded. Never throws. */
export function syncReminders(userId: string, home: HomeData, now = new Date()): Promise<void> {
  if (!native) return Promise.resolve();
  return inTurn(() => sync(userId, home, now)).catch(() => undefined);
}

let pending: ReturnType<typeof setTimeout> | null = null;
/** After a save: loads Home's data and reschedules (several saves in a row load once). */
export function resyncRemindersSoon(userId: string): void {
  if (!native) return;
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => {
    pending = null;
    void loadHomeData(getSupabase())
      .then((r) => (r.ok ? syncReminders(userId, r.data) : undefined))
      .catch(() => undefined);
  }, 1_500);
}

/** Sign out and account deletion: no reminder of this user stays scheduled on the phone. */
export async function cancelReminders(): Promise<void> {
  if (!native) return;
  if (pending) clearTimeout(pending);
  pending = null;
  await inTurn(() => Notifications.cancelAllScheduledNotificationsAsync()).catch(() => undefined);
}
