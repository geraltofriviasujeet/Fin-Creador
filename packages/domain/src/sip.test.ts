import { describe, expect, it } from "vitest";
import { isSipDate, nextSipDate, sipDatesBetween, sipDueDates, sipStatus, sipUpcomingDates } from "./sip";

const sip = (over: Partial<Parameters<typeof sipDueDates>[0]> = {}) => ({
  dayOfMonth: 5,
  startDate: "2026-09-05",
  endDate: null,
  pausedOn: null,
  handled: new Set<string>(),
  ...over,
});

describe("SIP dates (the same rule as sip_is_occurrence)", () => {
  it("falls on the day, or the month's last day when shorter", () => {
    expect(isSipDate({ dayOfMonth: 31, startDate: "2025-01-31", endDate: null }, "2025-02-28")).toBe(true);
    expect(isSipDate({ dayOfMonth: 31, startDate: "2025-01-31", endDate: null }, "2025-02-27")).toBe(false);
    expect(isSipDate({ dayOfMonth: 30, startDate: "2024-01-01", endDate: null }, "2024-02-29")).toBe(true);
    expect(isSipDate({ dayOfMonth: 31, startDate: "2025-01-01", endDate: null }, "2025-04-30")).toBe(true);
  });

  it("stays within the start and end dates, inclusive", () => {
    expect(isSipDate({ dayOfMonth: 5, startDate: "2025-03-06", endDate: null }, "2025-03-05")).toBe(false);
    expect(isSipDate({ dayOfMonth: 5, startDate: "2025-03-05", endDate: "2025-04-05" }, "2025-04-05")).toBe(true);
    expect(isSipDate({ dayOfMonth: 5, startDate: "2025-01-01", endDate: "2025-04-30" }, "2025-05-05")).toBe(false);
  });

  it("refuses a bad day or date", () => {
    expect(isSipDate({ dayOfMonth: 0, startDate: "2025-01-01", endDate: null }, "2025-01-01")).toBe(false);
    expect(isSipDate({ dayOfMonth: 32, startDate: "2025-01-01", endDate: null }, "2025-01-31")).toBe(false);
    expect(isSipDate({ dayOfMonth: 5, startDate: "2025-01-01", endDate: null }, "2025-02-30")).toBe(false);
  });

  it("lists dates across a year end, month-end clamped", () => {
    expect(sipDatesBetween({ dayOfMonth: 31, startDate: "2025-11-15", endDate: null }, "2025-11-01", "2026-03-01")).toEqual([
      "2025-11-30",
      "2025-12-31",
      "2026-01-31",
      "2026-02-28",
    ]);
    expect(sipDatesBetween({ dayOfMonth: 5, startDate: "2026-01-05", endDate: null }, "2026-02-01", "2026-01-01")).toEqual([]);
  });

  it("finds the next date on or after a day", () => {
    const s = { dayOfMonth: 10, startDate: "2026-12-10", endDate: null };
    expect(nextSipDate(s, "2026-12-08")).toBe("2026-12-10");
    expect(nextSipDate(s, "2026-12-10")).toBe("2026-12-10");
    expect(nextSipDate(s, "2026-12-11")).toBe("2027-01-10");
    expect(nextSipDate({ ...s, endDate: "2026-12-10" }, "2026-12-11")).toBeNull();
  });
});

describe("due and upcoming instalments", () => {
  it("keeps every missed instalment due until recorded or skipped", () => {
    expect(sipDueDates(sip(), "2026-12-08")).toEqual(["2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"]);
    expect(sipDueDates(sip({ handled: new Set(["2026-09-05", "2026-11-05"]) }), "2026-12-08")).toEqual(["2026-10-05", "2026-12-05"]);
  });

  it("is due on its own date, not before", () => {
    expect(sipDueDates(sip({ startDate: "2026-12-05" }), "2026-12-04")).toEqual([]);
    expect(sipDueDates(sip({ startDate: "2026-12-05" }), "2026-12-05")).toEqual(["2026-12-05"]);
  });

  it("while paused, nothing from the pause on is due or upcoming", () => {
    const paused = sip({ pausedOn: "2026-11-01" });
    expect(sipDueDates(paused, "2026-12-08")).toEqual(["2026-09-05", "2026-10-05"]);
    expect(sipUpcomingDates(paused, "2026-12-08", "2027-01-31")).toEqual([]);
  });

  it("lists upcoming instalments after today", () => {
    expect(sipUpcomingDates(sip(), "2026-12-05", "2027-02-05")).toEqual(["2027-01-05", "2027-02-05"]);
    expect(sipUpcomingDates(sip({ endDate: "2027-01-05" }), "2026-12-05", "2027-02-05")).toEqual(["2027-01-05"]);
  });
});

describe("status", () => {
  it("running, paused or ended", () => {
    expect(sipStatus(sip(), "2026-12-08")).toBe("running");
    expect(sipStatus(sip({ pausedOn: "2026-12-01" }), "2026-12-08")).toBe("paused");
    // Stopped today with a missed instalment: still shown until it is handled.
    expect(sipStatus(sip({ endDate: "2026-12-08" }), "2026-12-08")).toBe("running");
    const all = new Set(["2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"]);
    expect(sipStatus(sip({ endDate: "2026-12-08", handled: all }), "2026-12-08")).toBe("ended");
  });
});
