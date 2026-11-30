import type { ReactElement, ReactNode } from "react";
import { type RefreshControlProps, ScrollView, StyleSheet, View } from "react-native";
import { type Edge, SafeAreaView } from "react-native-safe-area-context";
import { KeyboardAvoider } from "@/components/keyboard-avoider";
import { TAB_SCREEN_BOTTOM_PADDING } from "@/components/ds";
import { colors, spacing } from "@/theme";

type Props = {
  children: ReactNode;
  /** Safe-area edges this screen pads itself; headers and tab bars handle the rest. */
  edges?: Edge[];
  /** Centre the content vertically (auth screens). */
  centered?: boolean;
  /** Pull to refresh. */
  refreshControl?: ReactElement<RefreshControlProps>;
  /** A tab screen: pad the bottom so the last row scrolls clear of the tab bar's raised ＋. */
  aboveTabBar?: boolean;
};

/** Scrollable page on the canvas background, keyboard-aware so focused inputs stay visible. */
export function Screen({ children, edges = [], centered, refreshControl, aboveTabBar }: Props) {
  return (
    <SafeAreaView edges={edges} style={styles.safe}>
      <KeyboardAvoider style={styles.flex}>
        <ScrollView
          contentContainerStyle={[styles.content, centered && styles.centered, aboveTabBar && styles.aboveTabBar]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          refreshControl={refreshControl}
        >
          <View style={styles.inner}>{children}</View>
        </ScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  content: { flexGrow: 1, padding: spacing[4], paddingBottom: spacing[8] },
  centered: { justifyContent: "center" },
  // Just clear of the tab bar's raised ＋, plus 24px.
  aboveTabBar: { paddingBottom: TAB_SCREEN_BOTTOM_PADDING },
  // Comfortable reading width on tablets.
  inner: { width: "100%", maxWidth: 560, alignSelf: "center", gap: spacing[4] },
});
