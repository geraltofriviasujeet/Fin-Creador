import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ASYNC_STORAGE_PREFIXES, SECURE_STORE_KEYS, SESSION_KEY_NAME, isOwnedAsyncKey } from "./local-keys";
import { appLockKey } from "./app-lock";
import { remindersKey } from "./reminders";
import { tutorialSeenKey } from "./tutorial";

// Account deletion wipes the keys in local-keys.ts (14.2). This finds every storage write in
// src/ and checks its key is covered, so a new key can't be left behind on the phone.

const SRC = join(__dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Every storage write: file and the text of its key argument. */
function writes(): { file: string; key: string }[] {
  const found: { file: string; key: string }[] = [];
  const call = /\b(AsyncStorage\.(?:setItem|multiSet|mergeItem)|SecureStore\.setItemAsync|SecureStore\.setItem|store\.setItem)\(\s*([^,]+),/g;
  for (const path of sources(SRC)) {
    const text = readFileSync(path, "utf8");
    for (const m of text.matchAll(call)) found.push({ file: relative(SRC, path), key: `${m[1]}(${m[2]!.trim()})` });
  }
  return found;
}

// Each reviewed write and the key it produces (a sample for keys built from an ID).
const COVERED: Record<string, () => { store: "async" | "secure"; key: string }> = {
  "lib/tutorial-store.ts AsyncStorage.setItem(tutorialSeenKey(userId))": () => ({ store: "async", key: tutorialSeenKey("u1") }),
  "lib/app-lock-store.ts AsyncStorage.setItem(appLockKey(userId))": () => ({ store: "async", key: appLockKey("u1") }),
  "lib/reminders-store.ts AsyncStorage.setItem(remindersKey(userId))": () => ({ store: "async", key: remindersKey("u1") }),
  "lib/session-storage.ts SecureStore.setItemAsync(KEY_NAME)": () => ({ store: "secure", key: SESSION_KEY_NAME }),
  // supabase-js's own session keys, passed through the encrypted adapter.
  "lib/encrypted-storage.ts store.setItem(key)": () => ({ store: "async", key: "sb-abcdefgh-auth-token" }),
};

describe("local data wipe list", () => {
  it("every storage write in src/ is reviewed and its key is wiped", () => {
    const found = writes().map((w) => `${w.file} ${w.key}`);
    expect(found.length).toBeGreaterThan(0);
    for (const site of found) {
      const covered = COVERED[site];
      expect(covered, `${site}: add its key to lib/local-keys.ts and this table`).toBeDefined();
      const { store, key } = covered!();
      if (store === "async") expect(isOwnedAsyncKey(key), site).toBe(true);
      else expect(SECURE_STORE_KEYS as readonly string[]).toContain(key);
    }
  });

  it("supabase-js session keys and our own keys are covered; other apps' keys are not", () => {
    expect(isOwnedAsyncKey("sb-abcdefgh-auth-token-code-verifier")).toBe(true);
    expect(isOwnedAsyncKey(tutorialSeenKey("u1"))).toBe(true);
    expect(isOwnedAsyncKey(appLockKey("u1"))).toBe(true);
    expect(isOwnedAsyncKey(remindersKey("u1"))).toBe(true);
    expect(isOwnedAsyncKey("expo-something")).toBe(false);
    expect(ASYNC_STORAGE_PREFIXES.length).toBeGreaterThan(0);
  });
});
