import { describe, expect, it } from "vitest";
import { rupeeFallbackWeight, rupeeFont, splitRupee } from "./rupee";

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

describe("rupeeFont", () => {
  it("Android draws ₹ in bundled Manrope at the same weight (the system-font span still showed DM Sans's ₹)", () => {
    expect(rupeeFont("android", "400")).toEqual({ fontFamily: "Manrope_400Regular" });
    expect(rupeeFont("android", "500")).toEqual({ fontFamily: "Manrope_500Medium" });
    expect(rupeeFont("android", "600")).toEqual({ fontFamily: "Manrope_600SemiBold" });
    expect(rupeeFont("android", "700")).toEqual({ fontFamily: "Manrope_700Bold" });
  });

  it("iOS keeps the system font at the same weight", () => {
    expect(rupeeFont("ios", "600")).toEqual({ fontFamily: "System", fontWeight: "600" });
  });
});
