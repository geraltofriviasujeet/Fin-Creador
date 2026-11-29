import { describe, expect, it } from "vitest";
import { handOverToRoma, takeRomaHandOver } from "./roma-handover";

describe("Roma hand-over", () => {
  it("gives the latest question once", () => {
    expect(takeRomaHandOver()).toBeNull();
    handOverToRoma("Can I reach Goa trip?");
    handOverToRoma("What if I save more each month for Goa trip?");
    expect(takeRomaHandOver()).toBe("What if I save more each month for Goa trip?");
    expect(takeRomaHandOver()).toBeNull();
  });

  it("keeps an empty hand-over (clear the box)", () => {
    handOverToRoma("");
    expect(takeRomaHandOver()).toBe("");
  });
});
