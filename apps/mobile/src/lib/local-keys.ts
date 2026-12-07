// Everything FinCreador writes on the phone (14.2), so account deletion can wipe it all.
// Pure (no React Native imports) for the unit test, which also checks that every storage write
// in src/ is listed here. Add new keys here first.
//
// AsyncStorage
//   - "sb-<project>-auth-token" (and "…-code-verifier"): the Supabase session, AES-encrypted
//     (lib/session-storage.ts; supabase-js picks the name).
//   - "fincreador.tutorial-seen.<user id>": the tutorial's seen flag (lib/tutorial-store.ts).
//   - "fincreador.app-lock.<user id>": the app lock's on/off and timeout (14.5, lib/app-lock-store.ts).
//   - "fincreador.reminders.<user id>": reminder settings (bill, short, limit, daily) and which notices went out, no amounts
//     or names (14.7, lib/reminders-store.ts).
// SecureStore
//   - "fin-creador.session-key": the AES key that seals the session (lib/session-storage.ts).
// In memory only (cleared too): the last app_activity day/build noted this run, Roma's
//   hand-overs between screens.
// Scheduled local notifications (14.7: bills and the daily 10 PM reminder): cancelled on sign out
//   and in lib/local-wipe.ts.

/** The SecureStore key of the session's AES key. */
export const SESSION_KEY_NAME = "fin-creador.session-key";

/** Every SecureStore key we write. */
export const SECURE_STORE_KEYS = [SESSION_KEY_NAME] as const;

/** Prefixes of every AsyncStorage key we write (ours, and supabase-js's session keys). */
export const ASYNC_STORAGE_PREFIXES = ["fincreador.", "sb-"] as const;

export const isOwnedAsyncKey = (key: string) => ASYNC_STORAGE_PREFIXES.some((p) => key.startsWith(p));
