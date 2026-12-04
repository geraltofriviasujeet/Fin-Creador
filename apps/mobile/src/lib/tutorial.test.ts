import { describe, expect, it } from "vitest";
import { TUTORIAL_CARDS, tutorialSeenKey, tutorialStep } from "./tutorial";

describe("tutorial", () => {
  it("has the seven cards in order, each with somewhere to show", () => {
    expect(TUTORIAL_CARDS.map((c) => c.id)).toEqual(["account", "income", "expense", "budget", "loans", "investments", "roma"]);
    for (const card of TUTORIAL_CARDS) expect(card.href).toBeTruthy();
  });

  it("remembers seen per user", () => {
    expect(tutorialSeenKey("user-a")).not.toBe(tutorialSeenKey("user-b"));
    expect(tutorialStep(0)).toBe("1 of 7");
    expect(tutorialStep(6)).toBe("7 of 7");
  });
});
