// App lock (14.5, phone only): the settings, their stored form and the lock rules. Pure (no
// React Native imports), so Vitest can test it; lib/app-lock-store.ts reads and writes it and
// components/app-lock.tsx shows the lock.
//
// Kept on this device only, one key per user (another account signed in on the same phone
// doesn't inherit it). Off by default. A missing or unreadable value counts as off, so a
// storage failure never locks anyone out.

export type LockTimeout = "immediately" | "1m" | "5m";

export type AppLockSettings = { enabled: boolean; timeout: LockTimeout };

/** Off; the wait it starts with when turned on is 1 min (owner, 2026-12-07). */
export const APP_LOCK_OFF: AppLockSettings = { enabled: false, timeout: "1m" };

export const LOCK_TIMEOUTS: readonly { value: LockTimeout; label: string; ms: number }[] = [
  { value: "immediately", label: "Immediately", ms: 0 },
  { value: "1m", label: "After 1 min", ms: 60_000 },
  { value: "5m", label: "After 5 min", ms: 300_000 },
];

/** The device-only key, one per user; under "fincreador." so account deletion wipes it. */
export const appLockKey = (userId: string) => `fincreador.app-lock.${userId}`;

export const serializeAppLock = (s: AppLockSettings) => JSON.stringify({ enabled: s.enabled, timeout: s.timeout });

/** The stored value, or off when it is missing or not one we wrote. */
export function parseAppLock(raw: string | null): AppLockSettings {
  if (!raw) return APP_LOCK_OFF;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return APP_LOCK_OFF;
    const { enabled, timeout } = v as Record<string, unknown>;
    if (enabled !== true) return APP_LOCK_OFF;
    const known = LOCK_TIMEOUTS.find((t) => t.value === timeout);
    return { enabled: true, timeout: known ? known.value : APP_LOCK_OFF.timeout };
  } catch {
    return APP_LOCK_OFF;
  }
}

/**
 * Back from the background: lock when the app was away at least the chosen time. A clock that
 * went backwards counts as time away, so changing the phone's clock can't skip the lock.
 */
export function lockOnReturn(settings: AppLockSettings, backgroundAt: number | null, now: number): boolean {
  if (!settings.enabled || backgroundAt === null) return false;
  const ms = LOCK_TIMEOUTS.find((t) => t.value === settings.timeout)?.ms ?? 0;
  const away = now - backgroundAt;
  return away < 0 || away >= ms;
}

// Cold start: the user whose stored session was restored when this JavaScript run started is
// asked once (if their lock is on). A sign-in later in the run isn't asked: they just proved it.
let firstUser: string | null | undefined;
let coldClaimed = false;

/** The first signed-in-or-out state of this run (later calls are ignored). */
export function noteFirstUser(userId: string | null): void {
  if (firstUser === undefined) firstUser = userId;
}

/** Whether this user may still get the cold-start lock (cover the app until their setting is read). */
export const mayBeColdStart = (userId: string): boolean => !coldClaimed && (firstUser === undefined || firstUser === userId);

/** True once, for the restored user; then never again in this run. */
export function claimColdStart(userId: string): boolean {
  if (!mayBeColdStart(userId)) return false;
  coldClaimed = true;
  return true;
}

/** The phone's way of unlocking, in words: "Face ID", "Touch ID", "fingerprint" or "passcode". */
export function unlockMethod(os: string, types: readonly ("fingerprint" | "face" | "iris")[]): string {
  if (os === "ios") return types.includes("face") ? "Face ID" : types.includes("fingerprint") ? "Touch ID" : "passcode";
  // Android: fingerprint first (face unlock on many phones is too weak for apps to use).
  if (types.includes("fingerprint")) return "fingerprint";
  if (types.includes("face")) return "face unlock";
  if (types.includes("iris")) return "iris";
  return "passcode";
}

/** Settings copy, shared by the card and the lock screen. */
export const APP_LOCK_TEXT = {
  title: "App lock",
  description: (method: string) =>
    `Ask for ${method} or your phone's passcode when FinCreador opens. Your phone checks it; FinCreador never sees it.`,
  noScreenLock: "Set up a screen lock (passcode, fingerprint or Face ID) on your phone first.",
  on: "App lock is on.",
  off: "App lock is off.",
  failed: "That didn’t work, so nothing changed.",
  lockedTitle: "FinCreador is locked",
  unlock: (method: string) => `Unlock with ${method}`,
  lockedHelp: "Can’t unlock? Sign out, then sign in again with your account.",
} as const;
