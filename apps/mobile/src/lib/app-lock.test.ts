import { describe, expect, it } from "vitest";
import { APP_LOCK_OFF, appLockKey, claimColdStart, lockOnReturn, mayBeColdStart, noteFirstUser, parseAppLock, serializeAppLock, unlockMethod } from "./app-lock";
import { isOwnedAsyncKey } from "./local-keys";

describe("app lock settings", () => {
  it("is off by default and when the stored value is missing or not ours", () => {
    for (const raw of [null, "", "nope", "null", "[]", "{}", '{"enabled":"true"}', '{"enabled":1}']) {
      expect(parseAppLock(raw), String(raw)).toEqual(APP_LOCK_OFF);
    }
  });

  it("starts at 1 min when turned on", () => {
    expect(APP_LOCK_OFF.timeout).toBe("1m");
  });

  it("round-trips each timeout; an unknown timeout falls back to 1 min", () => {
    for (const timeout of ["immediately", "1m", "5m"] as const) {
      expect(parseAppLock(serializeAppLock({ enabled: true, timeout }))).toEqual({ enabled: true, timeout });
    }
    expect(parseAppLock('{"enabled":true,"timeout":"1h"}')).toEqual({ enabled: true, timeout: "1m" });
  });

  it("keeps one key per user, wiped on account deletion", () => {
    expect(appLockKey("u1")).not.toBe(appLockKey("u2"));
    expect(isOwnedAsyncKey(appLockKey("u1"))).toBe(true);
  });
});

describe("lock on return from the background", () => {
  const t0 = 1_000_000;
  const on = (timeout: "immediately" | "1m" | "5m") => ({ enabled: true, timeout });

  it("never locks when off or when the app wasn't in the background", () => {
    expect(lockOnReturn(APP_LOCK_OFF, t0, t0 + 3_600_000)).toBe(false);
    expect(lockOnReturn(on("immediately"), null, t0)).toBe(false);
  });

  it("Immediately locks after any time away", () => {
    expect(lockOnReturn(on("immediately"), t0, t0)).toBe(true);
  });

  it("1 min and 5 min lock at the limit, not before", () => {
    expect(lockOnReturn(on("1m"), t0, t0 + 59_999)).toBe(false);
    expect(lockOnReturn(on("1m"), t0, t0 + 60_000)).toBe(true);
    expect(lockOnReturn(on("5m"), t0, t0 + 299_999)).toBe(false);
    expect(lockOnReturn(on("5m"), t0, t0 + 300_000)).toBe(true);
  });

  it("a clock moved backwards locks", () => {
    expect(lockOnReturn(on("5m"), t0, t0 - 1)).toBe(true);
  });
});

describe("unlock method wording", () => {
  it("names the phone's own method", () => {
    expect(unlockMethod("ios", ["face"])).toBe("Face ID");
    expect(unlockMethod("ios", ["fingerprint"])).toBe("Touch ID");
    expect(unlockMethod("android", ["fingerprint", "face"])).toBe("fingerprint");
    expect(unlockMethod("android", ["face"])).toBe("face unlock");
    expect(unlockMethod("ios", [])).toBe("passcode");
    expect(unlockMethod("android", ["fingerprint"])).toBe("fingerprint");
    expect(unlockMethod("android", [])).toBe("passcode");
  });
});

describe("cold-start lock", () => {
  it("asks the restored user once per run; a later sign-in or another account isn't asked", () => {
    expect(mayBeColdStart("u1")).toBe(true); // before the session is read
    noteFirstUser("u1");
    noteFirstUser(null); // later changes are ignored
    expect(mayBeColdStart("u2")).toBe(false);
    expect(claimColdStart("u2")).toBe(false);
    expect(claimColdStart("u1")).toBe(true);
    expect(claimColdStart("u1")).toBe(false); // signed out and in again: not asked
    expect(mayBeColdStart("u1")).toBe(false);
  });
});
