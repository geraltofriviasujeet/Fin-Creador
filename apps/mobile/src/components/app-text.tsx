import { mobile } from "@fin-creador/design-tokens";
import { type ComponentProps, type ReactNode, Children, createContext, useContext } from "react";
import { Platform, Text as RNText, TextInput as RNTextInput, StyleSheet } from "react-native";
import { type RupeeWeight, isRupee, rupeeFallbackWeight, rupeeFont, splitRupee } from "./rupee";

// Text and TextInput with the system font scale capped (13e PR 2): large text still grows, up
// to mobile.maxFontSizeMultiplier, so layouts don't break. React 19 ignores defaultProps on
// function components, so every screen imports these instead of react-native's (lint enforces it).
// In DM Sans text each ₹ is drawn in another font (14.0a, 14.1: see rupee.ts). A Text nested in
// another without a font of its own inherits the outer one, so the font is passed down too.

/** The font family of the enclosing Text, for nested Texts that set none. */
const InheritedFont = createContext<unknown>(undefined);

function withRupeeFallback(children: ReactNode, weight: RupeeWeight): ReactNode {
  // toArray keys any elements, so the mixed list below needs no keys of its own for them.
  const items = Children.toArray(children);
  if (!items.some((c) => typeof c === "string" && c.includes("₹"))) return children;
  return items.flatMap((child, i): ReactNode[] =>
    typeof child === "string"
      ? splitRupee(child).map((part, j) =>
          isRupee(part) ? (
            <RNText key={`r${i}.${j}`} style={rupeeFont(Platform.OS, weight)}>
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
  const inherited = useContext(InheritedFont);
  const family = StyleSheet.flatten(props.style)?.fontFamily ?? inherited;
  const weight = rupeeFallbackWeight(family);
  return (
    <RNText maxFontSizeMultiplier={mobile.maxFontSizeMultiplier} {...props}>
      <InheritedFont.Provider value={family}>{weight ? withRupeeFallback(children, weight) : children}</InheritedFont.Provider>
    </RNText>
  );
}

export function TextInput(props: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput maxFontSizeMultiplier={mobile.maxFontSizeMultiplier} {...props} />;
}
