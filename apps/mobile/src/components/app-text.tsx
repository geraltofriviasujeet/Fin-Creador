import { mobile } from "@fin-creador/design-tokens";
import type { ComponentProps } from "react";
import { Text as RNText, TextInput as RNTextInput } from "react-native";

// Text and TextInput with the system font scale capped (13e PR 2): large text still grows, up
// to mobile.maxFontSizeMultiplier, so layouts don't break. React 19 ignores defaultProps on
// function components, so every screen imports these instead of react-native's (lint enforces it).

export function Text(props: ComponentProps<typeof RNText>) {
  return <RNText maxFontSizeMultiplier={mobile.maxFontSizeMultiplier} {...props} />;
}

export function TextInput(props: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput maxFontSizeMultiplier={mobile.maxFontSizeMultiplier} {...props} />;
}
