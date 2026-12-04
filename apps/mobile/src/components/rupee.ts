// DM Sans (body text) draws ₹ like a struck-through "Z" in every weight; Manrope's ₹ is fine.
// Text set in DM Sans shows each ₹ in another font at the same weight instead: the system font
// on iOS (14.0a); on Android, where the system-font span still showed DM Sans's ₹ (tester,
// 4 Dec), Manrope, which the app bundles and whose ₹ already draws right there (14.1).
// Pure, so Vitest can test it (no React Native import).

const RUPEE = "₹";

/** DM Sans family → the system font weight to draw ₹ with; null when the font's own ₹ is fine. */
export function rupeeFallbackWeight(fontFamily: unknown): RupeeWeight | null {
  if (typeof fontFamily !== "string" || !fontFamily.startsWith("DMSans_")) return null;
  const weight = fontFamily.slice("DMSans_".length, "DMSans_".length + 3);
  return weight === "500" || weight === "600" || weight === "700" ? weight : "400";
}

/** "−₹130 today" → ["−", RUPEE, "130 today"]: each ₹ as its own part, other text kept as is. */
export function splitRupee(text: string): string[] {
  if (!text.includes(RUPEE)) return [text];
  const parts: string[] = [];
  let rest = text;
  for (let i = rest.indexOf(RUPEE); i >= 0; i = rest.indexOf(RUPEE)) {
    if (i > 0) parts.push(rest.slice(0, i));
    parts.push(RUPEE);
    rest = rest.slice(i + RUPEE.length);
  }
  if (rest) parts.push(rest);
  return parts;
}

export const isRupee = (part: string) => part === RUPEE;

export type RupeeWeight = "400" | "500" | "600" | "700";

/** The font a ₹ is drawn in: Android → bundled Manrope at the weight; iOS → the system font. */
export function rupeeFont(platform: string, weight: RupeeWeight): { fontFamily?: string; fontWeight?: RupeeWeight } {
  if (platform === "android") {
    const family = { "400": "Manrope_400Regular", "500": "Manrope_500Medium", "600": "Manrope_600SemiBold", "700": "Manrope_700Bold" }[weight];
    return { fontFamily: family };
  }
  return { fontFamily: platform === "ios" ? "System" : undefined, fontWeight: weight };
}
