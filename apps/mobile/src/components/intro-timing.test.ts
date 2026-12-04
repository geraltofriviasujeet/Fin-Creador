import { describe, expect, it } from "vitest";
import { introDurationMs, introPending, markIntroDone } from "./intro-timing";

describe("intro", () => {
  it("stays 2 to 3 seconds, with or without motion", () => {
    for (const reduce of [false, true]) {
      expect(introDurationMs(reduce)).toBeGreaterThanOrEqual(2_000);
      expect(introDurationMs(reduce)).toBeLessThanOrEqual(3_000);
    }
    expect(introDurationMs(false)).toBe(2_400);
  });

  it("plays once per cold start", () => {
    expect(introPending()).toBe(true);
    expect(introPending()).toBe(true); // asking twice (a double render) doesn't use it up
    markIntroDone();
    expect(introPending()).toBe(false);
  });
});
