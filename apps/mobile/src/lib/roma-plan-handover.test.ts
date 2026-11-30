import { describe, expect, it } from "vitest";
import { pickModel, planGoalAdded, planGoalOf, takePickedModel } from "./roma-plan-handover";

describe("roma plan hand-over", () => {
  it("remembers the goal added from a plan by its turn, and only that one", () => {
    expect(planGoalOf("m1")).toBeNull();
    planGoalAdded("m1", { id: "g1", name: "Goa in January" });
    expect(planGoalOf("m1")).toEqual({ id: "g1", name: "Goa in January" });
    expect(planGoalOf("m2")).toBeNull();
    expect(planGoalOf(null)).toBeNull();
  });

  it("hands a picked model to the Roma tab once", () => {
    const plan = { kind: "purchase" as const, item: "bike" as const, make: "Honda", model: "Shine", month: null, depositMinor: null };
    pickModel(plan, "Plan: buying a Honda Shine");
    expect(takePickedModel()).toEqual({ plan, words: "Plan: buying a Honda Shine" });
    expect(takePickedModel()).toBeNull();
  });
});
