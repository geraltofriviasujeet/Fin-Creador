import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { NetWorthCard } from "@/components/plan/net-worth-card";
import { Screen } from "@/components/screen";
import { useNetWorth } from "@/lib/plan-data";
import { colors, spacing } from "@/theme";

// Net worth (13e PR 3), opened from Home's avatar menu; it was the top of the Plan tab. The same
// card and figures (the shared netWorth), read on each visit and on pull to refresh.
export default function NetWorthScreen() {
  const { state, refresh } = useNetWorth();
  const [pulling, setPulling] = useState(false);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={() => {
            setPulling(true);
            void refresh().finally(() => setPulling(false));
          }}
          tintColor={colors.ink}
        />
      }
    >
      <View testID="net-worth-screen" style={styles.page}>
        <NetWorthCard state={state} retry={() => void refresh()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ page: { gap: spacing[4] } });
