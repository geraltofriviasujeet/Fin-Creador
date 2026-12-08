import { describe, expect, it } from "vitest";
import {
  DAILY_TEXT,
  EMPTY_MEMORY,
  MAX_BILL_REMINDERS,
  REMINDER_TEXT,
  billAndSipReminders,
  billReminders,
  dailyReminders,
  limitNotice,
  parseMemory,
  remindersKey,
  serializeMemory,
  shortfallNotice,
  wallClockInstant,
} from "./reminders";

const IST = "Asia/Kolkata";
const bill = (id: string, dueDate: string, name = "Claude Pro") => ({ id, name, dueDate });

describe("reminder memory", () => {
  it("starts with every type on and the intro unanswered", () => {
    for (const raw of [null, "", "nope", "[]", "null", "{}"]) expect(parseMemory(raw), String(raw)).toEqual(EMPTY_MEMORY);
    expect(EMPTY_MEMORY.settings).toEqual({ bill: true, short: true, limit: true, daily: true });
  });

  it("round-trips and ignores values that aren't ours", () => {
    const m = { settings: { bill: false, short: true, limit: false, daily: false }, introAnswered: true, shortSent: ["a:b"], limitSentOn: "2026-12-07" };
    expect(parseMemory(serializeMemory(m))).toEqual(m);
    expect(parseMemory('{"settings":{"bill":"no"},"introAnswered":1,"shortSent":[1,"x"],"limitSentOn":"soon"}')).toEqual({
      ...EMPTY_MEMORY,
      shortSent: ["x"],
    });
  });

  it("is kept per user under a key account deletion wipes", () => {
    expect(remindersKey("u1")).toBe("fincreador.reminders.u1");
  });
});

describe("wallClockInstant", () => {
  it("is 9 AM in the profile's time zone", () => {
    expect(wallClockInstant("2026-12-08", 9, IST).toISOString()).toBe("2026-12-08T03:30:00.000Z");
    expect(wallClockInstant("2026-12-08", 9, "UTC").toISOString()).toBe("2026-12-08T09:00:00.000Z");
  });

  it("follows daylight saving", () => {
    expect(wallClockInstant("2026-07-01", 9, "Europe/London").toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(wallClockInstant("2026-12-01", 9, "Europe/London").toISOString()).toBe("2026-12-01T09:00:00.000Z");
    // US change day (8 Mar 2026): 9 AM is already summer time.
    expect(wallClockInstant("2026-03-08", 9, "America/New_York").toISOString()).toBe("2026-03-08T13:00:00.000Z");
  });
});

describe("billReminders", () => {
  const now = new Date("2026-12-07T05:00:00Z"); // 10:30 AM on 7 Dec in India

  it("reminds at 9 AM the day before, with the name and no amount", () => {
    const [r] = billReminders([bill("b1", "2026-12-10")], now, IST);
    expect(r).toEqual({ id: "b1", title: "Bill due tomorrow", body: "Claude Pro is due tomorrow.", at: new Date("2026-12-09T03:30:00Z") });
    expect(r!.body).not.toMatch(/₹|\d/);
  });

  it("skips bills whose reminder time has passed: overdue, due today, due tomorrow after 9 AM", () => {
    const bills = [bill("old", "2026-12-01"), bill("today", "2026-12-07"), bill("tomorrow", "2026-12-08"), bill("later", "2026-12-09")];
    expect(billReminders(bills, now, IST).map((r) => r.id)).toEqual(["later"]);
    const early = new Date("2026-12-07T03:00:00Z"); // 8:30 AM in India
    expect(billReminders(bills, early, IST).map((r) => r.id)).toEqual(["tomorrow", "later"]);
  });

  it("schedules 40 of 60 bills, soonest first, one per bill", () => {
    const many = Array.from({ length: 60 }, (_, i) => bill(`b${String(i).padStart(2, "0")}`, `2026-12-${String((i % 22) + 9).padStart(2, "0")}`));
    const out = billReminders([...many, many[0]!], now, IST);
    expect(MAX_BILL_REMINDERS).toBe(40);
    expect(out).toHaveLength(40);
    expect(new Set(out.map((r) => r.id)).size).toBe(out.length);
    for (let i = 1; i < out.length; i++) expect(out[i]!.at.getTime()).toBeGreaterThanOrEqual(out[i - 1]!.at.getTime());
  });

  it("leaves out bills due more than 30 days ahead", () => {
    const out = billReminders([bill("in", "2027-01-06"), bill("out", "2027-01-07")], now, IST);
    expect(out.map((r) => r.id)).toEqual(["in"]);
  });

  it("tidies long or empty names", () => {
    const [long, empty] = billReminders([bill("a", "2026-12-10", "x".repeat(100)), bill("b", "2026-12-11", "  ")], now, IST);
    expect(long!.body.length).toBeLessThan(80);
    expect(empty!.body).toBe("A bill is due tomorrow.");
  });
});

describe("shortfallNotice", () => {
  const s = (accountId: string, id: string, name = "Rent") => ({ accountId, bill: { id, name, dueDate: "2026-12-15" } });

  it("notifies a new warning once, without amounts or account names", () => {
    const first = shortfallNotice([s("acc1", "rent")], []);
    expect(first.notice).toEqual({ title: "Money may run short", body: "Rent on 15 Dec may leave an account short. Open FinCreador to see." });
    expect(first.sent).toEqual(["acc1:rent"]);
    expect(shortfallNotice([s("acc1", "rent")], first.sent).notice).toBeNull();
  });

  it("notifies again only after the warning went away and came back", () => {
    const gone = shortfallNotice([], ["acc1:rent"]);
    expect(gone).toEqual({ notice: null, sent: [] });
    expect(shortfallNotice([s("acc1", "rent")], gone.sent).notice).not.toBeNull();
  });

  it("puts several new warnings in one notice", () => {
    const r = shortfallNotice([s("a", "1"), s("b", "2", "EMI"), s("c", "3")], ["a:1"]);
    expect(r.notice?.body).toBe("EMI on 15 Dec and 1 more may leave an account short. Open FinCreador to see.");
    expect(r.sent).toEqual(["a:1", "b:2", "c:3"]);
  });
});

describe("limitNotice", () => {
  const over = { today: { leftTodayMinor: -1 } };
  it("is sent once a day, only once spending passes the limit", () => {
    expect(limitNotice(null, "2026-12-07", null)).toBeNull();
    expect(limitNotice({ today: { leftTodayMinor: 0 } }, "2026-12-07", null)).toBeNull();
    expect(limitNotice(over, "2026-12-07", null)?.title).toBe("Daily spend limit passed");
    expect(limitNotice(over, "2026-12-07", "2026-12-07")).toBeNull();
    expect(limitNotice(over, "2026-12-08", "2026-12-07")).not.toBeNull();
    expect(limitNotice(over, "2026-12-07", null)?.body).not.toMatch(/₹|\d/);
  });
});

describe("dailyReminders", () => {
  const iso = (ds: Date[]) => ds.map((d) => d.toISOString());
  const morning = new Date("2026-12-07T05:00:00Z"); // 10:30 AM in India

  it("is 10 PM today when nothing was added, plus the next 2 days", () => {
    expect(iso(dailyReminders(morning, IST, false))).toEqual(["2026-12-07T16:30:00.000Z", "2026-12-08T16:30:00.000Z", "2026-12-09T16:30:00.000Z"]);
  });

  it("skips today once something was added, or once 10 PM has passed", () => {
    expect(iso(dailyReminders(morning, IST, true))).toEqual(["2026-12-08T16:30:00.000Z", "2026-12-09T16:30:00.000Z"]);
    const late = new Date("2026-12-07T17:00:00Z"); // 10:30 PM in India
    expect(iso(dailyReminders(late, IST, false))).toEqual(["2026-12-08T16:30:00.000Z", "2026-12-09T16:30:00.000Z"]);
  });

  it("uses the profile's day, not the phone's", () => {
    // 1 AM on 8 Dec in India is still 7 Dec in UTC.
    const night = new Date("2026-12-07T19:30:00Z");
    expect(iso(dailyReminders(night, IST, false))[0]).toBe("2026-12-08T16:30:00.000Z");
  });

  it("says the owner's words, no amounts", () => {
    expect(DAILY_TEXT.body).toBe("Did you spend anything today? Add it in a few seconds.");
  });
});

describe("wording", () => {
  it("has one setting per type", () => {
    expect(REMINDER_TEXT.types.map((t) => t.type)).toEqual(["bill", "short", "limit", "daily"]);
  });
});

describe("SIP reminders (14.8c)", () => {
  const now = new Date("2026-12-07T05:00:00Z"); // 10:30 AM on 7 Dec in India
  const day = (date: string, fundName = "Example Flexi Cap Fund") => ({ id: `sip:s1:${date}`, fundName, date });

  it("reminds at 9 AM on the SIP day, with the fund and no amount", () => {
    const [r] = billAndSipReminders([], [day("2026-12-10")], now, IST);
    expect(r).toEqual({ id: "sip:s1:2026-12-10", title: "SIP due today", body: "Your Example Flexi Cap Fund SIP is due today.", at: new Date("2026-12-10T03:30:00Z") });
    expect(r!.body).not.toMatch(/₹|\d/);
  });

  it("gets no 'Bill due tomorrow' as well, and shares the cap with bills", () => {
    const sipBill = { id: "sip:s1:2026-12-10", name: "Example Flexi Cap Fund SIP", dueDate: "2026-12-10" };
    const out = billAndSipReminders([sipBill, bill("b1", "2026-12-09")], [day("2026-12-10")], now, IST);
    expect(out.map((r) => [r.id, r.title])).toEqual([
      ["b1", "Bill due tomorrow"],
      ["sip:s1:2026-12-10", "SIP due today"],
    ]);
    const bills = Array.from({ length: 45 }, (_, i) => bill(`b${i}`, `2026-12-${String((i % 20) + 9).padStart(2, "0")}`));
    expect(billAndSipReminders(bills, [day("2026-12-09")], now, IST)).toHaveLength(MAX_BILL_REMINDERS);
  });

  it("skips a SIP day whose 9 AM has passed", () => {
    expect(billAndSipReminders([], [day("2026-12-07")], now, IST)).toEqual([]);
  });
});
