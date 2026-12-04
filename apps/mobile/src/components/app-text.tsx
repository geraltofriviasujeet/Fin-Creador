import { mobile } from "@fin-creador/design-tokens";
import { type ComponentProps, type ReactNode, Children } from "react";
import { Platform, Text as RNText, TextInput as RNTextInput, StyleSheet } from "react-native";
import { isRupee, rupeeFallbackWeight, splitRupee } from "./rupee";

// Text and TextInput with the system font scale capped (13e PR 2): large text still grows, up
// to mobile.maxFontSizeMultiplier, so layouts don't break. React 19 ignores defaultProps on
// function components, so every screen imports these instead of react-native's (lint enforces it).
// In DM Sans text each ₹ is drawn in the system font (14.0a, see rupee.ts).

const SYSTEM_FONT = Platform.select({ ios: "System", android: "sans-serif", default: undefined });

function withRupeeFallback(children: ReactNode, weight: "400" | "500" | "600" | "700"): ReactNode {
  // toArray keys any elements, so the mixed list below needs no keys of its own for them.
  const items = Children.toArray(children);
  if (!items.some((c) => typeof c === "string" && c.includes("₹"))) return children;
  return items.flatMap((child, i): ReactNode[] =>
    typeof child === "string"
      ? splitRupee(child).map((part, j) =>
          isRupee(part) ? (
            <RNText key={`r${i}.${j}`} style={{ fontFamily: SYSTEM_FONT, fontWeight: weight }}>
              {part}
            </RNText>
          ) : (
            part
          ),
        )
      : [child],
  );
}

export function Text({ children, ...props }: ComponentProps<typeof RNText>) {
  const weight = rupeeFallbackWeight(StyleSheet.flatten(props.style)?.fontFamily);
  return (
    <RNText maxFontSizeMultiplier={mobile.maxFontSizeMultiplier} {...props}>
      {weight ? withRupeeFallback(children, weight) : children}
    </RNText>
  );
}

export function TextInput(props: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput maxFontSizeMultiplier={mobile.maxFontSizeMultiplier} {...props} />;
}
