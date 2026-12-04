import { describe, expect, it } from "vitest";
import { introDurationMs, introPending, markIntroDone } from "./intro-timing";

describe("intro", () => {
  it("lasts about 1.5 to 2 seconds, with or without motion", () => {
    for (const reduce of [false, true]) {
      expect(introDurationMs(reduce)).toBeGreaterThanOrEqual(1_000);
      expect(introDurationMs(reduce)).toBeLessThanOrEqual(2_000);
    }
    expect(introDurationMs(false)).toBe(1_800);
  });

  it("plays once per cold start", () => {
    expect(introPending()).toBe(true);
    expect(introPending()).toBe(true); // asking twice (a double render) doesn't use it up
    markIntroDone();
    expect(introPending()).toBe(false);
  });
});
