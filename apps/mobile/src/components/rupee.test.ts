import { describe, expect, it } from "vitest";
import { rupeeFallbackWeight, splitRupee } from "./rupee";

describe("splitRupee", () => {
  it("leaves text without ₹ alone", () => {
    expect(splitRupee("spent today")).toEqual(["spent today"]);
  });

  it("puts each ₹ in its own part", () => {
    expect(splitRupee("₹0 spent today")).toEqual(["₹", "0 spent today"]);
    expect(splitRupee("−₹130")).toEqual(["−", "₹", "130"]);
    expect(splitRupee("₹1,200 of ₹5,000")).toEqual(["₹", "1,200 of ", "₹", "5,000"]);
  });
});

describe("rupeeFallbackWeight", () => {
  it("only DM Sans needs the fallback, at its own weight", () => {
    expect(rupeeFallbackWeight("DMSans_400Regular")).toBe("400");
    expect(rupeeFallbackWeight("DMSans_600SemiBold")).toBe("600");
    expect(rupeeFallbackWeight("Manrope_800ExtraBold")).toBeNull();
    expect(rupeeFallbackWeight(undefined)).toBeNull();
  });
});
