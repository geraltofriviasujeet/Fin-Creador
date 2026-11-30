import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { PlanBudgetsSection } from "@/components/plan/budgets";
import { PlanGoalsSection } from "@/components/plan/goals";
import { Screen } from "@/components/screen";
import { BellAndSettings, TabHeader } from "@/components/tab-header";
import { useBudgets, useGoalsView } from "@/lib/plan-data";
import { colors } from "@/theme";

// The Goals tab (was Plan; 13e PR 3): the web Goals page on the phone, Goals then Monthly budgets,
// each a summary card that opens its own screen. Loans & liabilities, Net worth, Investments and
// Recurring (bills that repeat) open from Home's avatar menu. The route stays "plan" because
// /goals is the full Goals screen. The header is Activity's pattern: the title with the bell and
// Settings; the raised + in the tab bar is the only add button. Both sections load on each visit.
export default function GoalsTab() {
  const budgets = useBudgets();
  const goals = useGoalsView();
  const [pulling, setPulling] = useState(false);
  const refreshBudgets = budgets.refresh;
  const refreshGoals = goals.refresh;
  const refreshAll = useCallback(() => Promise.all([refreshGoals(), refreshBudgets()]), [refreshGoals, refreshBudgets]);
  useFocusEffect(
    useCallback(() => {
      void refreshAll();
    }, [refreshAll]),
  );

  return (
    <View testID="goals-tab" style={styles.page}>
      <TabHeader title="Goals">
        <BellAndSettings />
      </TabHeader>
      <Screen
        aboveTabBar
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => {
              setPulling(true);
              void refreshAll().finally(() => setPulling(false));
            }}
            tintColor={colors.ink}
          />
        }
      >
        <PlanGoalsSection state={goals.state} retry={() => void refreshGoals()} />
        <PlanBudgetsSection state={budgets.state} retry={() => void refreshBudgets()} />
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: colors.canvas } });
