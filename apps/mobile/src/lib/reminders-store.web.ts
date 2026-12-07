import type { HomeData } from "@fin-creador/api";
import { EMPTY_MEMORY, type ReminderMemory } from "./reminders";
import type { PermissionState } from "./reminders-store";

// Expo web (the mobile E2E only): no reminders, and expo-notifications is never loaded.

export const setUpNotifications = (): void => undefined;
export const readReminderMemory = async (_userId: string): Promise<ReminderMemory> => EMPTY_MEMORY;
export const notificationPermission = async (): Promise<PermissionState> => ({ status: "denied", canAskAgain: false });
export const askNotificationPermission = notificationPermission;
export const updateReminderMemory = async (_userId: string, _change: (m: ReminderMemory) => ReminderMemory): Promise<boolean> => false;
export const syncReminders = async (_userId: string, _home: HomeData, _now?: Date): Promise<void> => undefined;
export const resyncRemindersSoon = (_userId: string): void => undefined;
export const cancelReminders = async (): Promise<void> => undefined;
