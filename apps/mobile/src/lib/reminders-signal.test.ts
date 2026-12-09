import { describe, expect, it } from "vitest";
import { remindersOnSignal } from "./reminders";

const ALL_OFF = { bill: false, short: false, limit: false, daily: false };

describe("remindersOnSignal", () => {
  it("is on only with a reminder on and notifications allowed", () => {
    expect(remindersOnSignal({ ...ALL_OFF, daily: true }, "granted")).toBe(true);
    expect(remindersOnSignal({ ...ALL_OFF, daily: true }, "denied")).toBe(false);
    expect(remindersOnSignal({ ...ALL_OFF, bill: true }, "undetermined")).toBe(false);
    expect(remindersOnSignal(ALL_OFF, "granted")).toBe(false);
  });
});
