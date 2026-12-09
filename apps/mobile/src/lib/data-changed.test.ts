import { describe, expect, it, vi } from "vitest";
import { HOME_FRESH_MS, lastWriteAt, shouldAutoReload, withWriteNotes } from "./data-changed";

const T = 1_000_000;

describe("shouldAutoReload (Home on focus or resume)", () => {
  it("loads when nothing is shown yet", () => {
    expect(shouldAutoReload({ running: false, loadStartedAt: null, lastWriteAt: 0, now: T })).toBe(true);
  });
  it("never starts a second load while one runs", () => {
    expect(shouldAutoReload({ running: true, loadStartedAt: null, lastWriteAt: T, now: T })).toBe(false);
  });
  it("skips Home loaded less than 30 s ago", () => {
    expect(shouldAutoReload({ running: false, loadStartedAt: T, lastWriteAt: 0, now: T + HOME_FRESH_MS - 1 })).toBe(false);
  });
  it("reloads after 30 s", () => {
    expect(shouldAutoReload({ running: false, loadStartedAt: T, lastWriteAt: 0, now: T + HOME_FRESH_MS })).toBe(true);
  });
  it("reloads at once when something was saved after the load started", () => {
    expect(shouldAutoReload({ running: false, loadStartedAt: T, lastWriteAt: T + 5, now: T + 10 })).toBe(true);
  });
});

describe("withWriteNotes", () => {
  const ok = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
  const failed = vi.fn(async () => new Response("{}", { status: 400 })) as unknown as typeof fetch;

  it("notes a successful database write", async () => {
    const before = lastWriteAt();
    await new Promise((r) => setTimeout(r, 2));
    await withWriteNotes(ok)("https://x.test/rest/v1/rpc/post_recurring", { method: "POST" });
    expect(lastWriteAt()).toBeGreaterThan(before);
  });
  it("ignores reads, failed writes and auth requests", async () => {
    await withWriteNotes(ok)("https://x.test/rest/v1/rpc/post_recurring", { method: "POST" });
    const before = lastWriteAt();
    await new Promise((r) => setTimeout(r, 2));
    await withWriteNotes(ok)("https://x.test/rest/v1/rpc/home_summary", { method: "GET" });
    await withWriteNotes(failed)("https://x.test/rest/v1/rpc/post_recurring", { method: "POST" });
    await withWriteNotes(ok)("https://x.test/auth/v1/token?grant_type=refresh_token", { method: "POST" });
    expect(lastWriteAt()).toBe(before);
  });
});
