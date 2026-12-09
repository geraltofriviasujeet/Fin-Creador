import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPressGuard } from "./press-guard";

describe("createPressGuard (one press at a time)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ignores a second tap while an async press is still saving", async () => {
    let finish: () => void = () => {};
    const save = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const press = createPressGuard()(save)!;
    press();
    press();
    expect(save).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    press();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("releases after a failed save too", async () => {
    const save = vi.fn(() => Promise.reject(new Error("offline")));
    const press = createPressGuard()(save)!;
    press();
    await vi.advanceTimersByTimeAsync(0);
    press();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("never holds a handler that returns at once (fix the field, tap Save again)", () => {
    const tap = vi.fn();
    const press = createPressGuard()(tap)!;
    press();
    press();
    expect(tap).toHaveBeenCalledTimes(2);
  });

  it("no handler stays no handler", () => {
    expect(createPressGuard()(undefined)).toBeUndefined();
  });
});
