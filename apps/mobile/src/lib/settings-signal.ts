import type { AppSettingsSignal } from "@fin-creador/api";
import { readAppLock } from "./app-lock-store";
import { remindersOnSignal } from "./reminders";
import { notificationPermission, readReminderMemory } from "./reminders-store";

// The two settings the daily app-open signal carries (15a-2c): app lock on, and reminders on.
// "Reminders on" is at least one reminder type on AND notifications allowed by the phone. Only
// these two true / false values leave the phone: no lock wait, reminder times or types.

/** This device's two settings for the signal; null when they can't be read (the signal goes without them). */
export async function readSettingsSignal(userId: string): Promise<AppSettingsSignal | null> {
  try {
    const [lock, memory, permission] = await Promise.all([readAppLock(userId), readReminderMemory(userId), notificationPermission()]);
    return { appLockOn: lock.enabled, remindersOn: remindersOnSignal(memory.settings, permission.status) };
  } catch {
    return null;
  }
}
