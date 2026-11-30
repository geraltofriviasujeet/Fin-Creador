import { planHeading } from "@fin-creador/api";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { Sheet } from "@/components/income/sheet";
import { PlanView } from "@/components/roma/plan-view";
import { pickModel, shownPlan, usePlanGoal } from "@/lib/roma-plan-handover";
import { dsText, spacing } from "@/theme";

// A Roma plan on the phone (13d PR 6), as the web's plan modal: the heading, the plan, and
// "Create travel goal" ("Create goal" for a purchase), which opens the goal sheet prefilled from
// the plan; nothing is saved until the person adds it there, and the goal then links to the
// plan's turn. A plan that couldn't be saved can't be added; a shortlist isn't a goal (each model
// has "Pick this model", which makes that model's plan back in the chat). The plan comes from the
// Roma tab in memory (lib/roma-plan-handover.ts).

export default function RomaPlanSheet() {
  const router = useRouter();
  const [shown] = useState(shownPlan);
  const goal = usePlanGoal(shown?.messageId ?? null, shown?.goal ?? null);
  if (!shown) {
    return (
      <Sheet eyebrow="Roma" title="Plan">
        <FormMessage tone="error" message="This plan isn't open any more. Go back to Roma and open it again." />
      </Sheet>
    );
  }
  const { plan, madeOn, messageId } = shown;
  const heading = planHeading(plan, madeOn);
  return (
    <Sheet eyebrow={heading.eyebrow} title={heading.title}>
      <View style={styles.gap}>
        <Text style={dsText.caption}>{heading.subline}</Text>
        {goal ? (
          <View style={styles.gap} testID="plan-goal-added">
            <FormMessage tone="success" message={`Added to your goals as “${goal.name}”. Roma reads it like any other goal.`} />
            <Button label="Open Goals" variant="secondary" size="small" onPress={() => router.dismissTo("/goals")} />
          </View>
        ) : null}
        <PlanView
          plan={plan}
          madeOn={madeOn}
          onPickModel={(request, words) => {
            pickModel(request, words);
            router.back();
          }}
        />
        {!messageId && !plan.candidates ? <Text style={dsText.caption}>Not saved, so it can’t be added to your goals. Ask again to make it once more.</Text> : null}
        {messageId && !goal && !plan.candidates ? (
          <Button label={plan.kind === "trip" ? "Create travel goal" : "Create goal"} fullWidth onPress={() => router.push({ pathname: "/sheets/goal", params: { action: "plan" } })} />
        ) : null}
        <Button label="Close" variant="secondary" fullWidth onPress={() => router.back()} />
        <Text style={dsText.caption}>Save as PDF is on the web.</Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({ gap: { gap: spacing[4] } });
