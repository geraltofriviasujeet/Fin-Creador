import { formatClockTime } from "@fin-creador/domain";
import { useFocusEffect, useRouter } from "expo-router";
import { CircleAlert, CloudOff, Landmark } from "lucide-react-native";
import { useCallback, useEffect } from "react";
import { AppState, RefreshControl, StyleSheet, View } from "react-native";
import { Button, EmptyState, OfflineBanner, WarningBanner } from "@/components/ds";
import { HomeHeader } from "@/components/home/home-header";
import { AskRomaCard, ComingUp, HeroCard, HomeSkeleton, QuickActions, WhereItWent, YourMoney } from "@/components/home/sections";
import { Screen } from "@/components/screen";
import { useAuth } from "@/lib/auth";
import { useHomeData } from "@/lib/home-data";
import { syncReminders } from "@/lib/reminders-store";
import { mobile, spacing } from "@/theme";

// Home (Sprint 13a PR 4, design-spec §5): greeting, Safe to spend, quick actions, Coming up,
// Where it went, Your money and Ask Roma. Reloads when it comes back into focus or the app
// comes back to the foreground, if it is older than 30 s or anything was saved since (after an
// entry is saved the sheet closes and Home comes back into focus), so the runs-short warning is
// worked out on the live balances; never two loads at once (lib/home-data.ts). Memory only.
// Each load also reschedules the phone's reminders (14.7, lib/reminders-store.ts).
export default function HomeScreen() {
  const router = useRouter();
  const auth = useAuth();
  const userId = auth.status === "signedIn" ? auth.session.user.id : null;
  const { state, refresh } = useHomeData();
  const loaded = state.status === "ready" && !state.refreshing && state.problem === null ? state.data : null;
  useEffect(() => {
    if (userId && loaded) void syncReminders(userId, loaded);
  }, [userId, loaded]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const now = new Date();
  const ready = state.status === "ready" ? state : null;
  const header = (
    <HomeHeader
      profile={ready ? { name: ready.data.name, timeZone: ready.data.timeZone } : null}
      reminders={ready ? ready.data.reminders : null}
      now={now}
    />
  );

  let body;
  if (state.status === "loading") {
    body = <HomeSkeleton />;
  } else if (state.status === "offline") {
    body = (
      <EmptyState
        icon={CloudOff}
        title="You're offline"
        body="Home will load when your phone is back online."
        action={{ label: "Try again", onPress: () => void refresh({ force: true }) }}
      />
    );
  } else if (state.status === "error") {
    body = <EmptyState icon={CircleAlert} title="We couldn't load Home" body={state.message} action={{ label: "Retry", onPress: () => void refresh({ force: true }) }} />;
  } else if (state.data.isNew) {
    body = (
      <>
        <EmptyState
          icon={Landmark}
          title="Start with an account"
          body="Add the bank account or cash you spend from. Safe to spend, bills and your money show up here as you record them."
          action={{ label: "Add an account", onPress: () => router.push({ pathname: "/sheets/account", params: { kind: "bank" } }) }}
        />
        <View style={styles.secondary}>
          <Button label="Add expense" variant="secondary" onPress={() => router.push({ pathname: "/add", params: { type: "expense" } })} />
        </View>
      </>
    );
  } else {
    const { data, problem, loadedAt } = state;
    body = (
      <>
        {problem === "offline" ? <OfflineBanner detail={`Showing what was loaded at ${formatClockTime(loadedAt, data.timeZone)}.`} /> : null}
        {problem === "error" ? <WarningBanner message="We couldn't refresh Home. Showing what was loaded earlier." action={{ label: "Retry", onPress: () => void refresh({ force: true }) }} /> : null}
        <HeroCard home={data} />
        <QuickActions />
        <ComingUp home={data} />
        <WhereItWent home={data} />
        <YourMoney home={data} />
        <AskRomaCard />
      </>
    );
  }

  return (
    <View style={styles.page}>
      {header}
      <Screen aboveTabBar refreshControl={<RefreshControl refreshing={ready?.refreshing ?? false} onRefresh={() => void refresh({ force: true })} />}>{body}</Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: mobile.colors.canvas },
  // Centred under the empty state's primary action (a Button sizes to its label).
  secondary: { alignSelf: "center", marginTop: -spacing[4] },
});
