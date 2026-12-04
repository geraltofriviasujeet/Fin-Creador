import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet } from "react-native";
import { Text } from "@/components/app-text";
import { LogoMark } from "@/components/logo";
import { useReducedMotion } from "@/components/ds/motion";
import { INTRO_TAGLINE, INTRO_TIMING as T } from "@/components/intro-timing";
import { colors, fontFamily } from "@/theme";

// The opening intro (14.0b), on a cold start only: on the same forest background as the native
// splash, the logo fades and scales in, then "FinCreador", then the tagline; then it fades into
// the app. The app (and the stored session) loads underneath meanwhile, so the intro adds no
// waiting; it leaves once both the animation and `ready` are done. Reduce motion: shown still.

const LOGO = 88;

export function Intro({ ready, onShown, onDone }: { ready: boolean; onShown: () => void; onDone: () => void }) {
  const reduce = useReducedMotion();
  const [[logo, word, tag, fade]] = useState(() => [new Animated.Value(0), new Animated.Value(0), new Animated.Value(0), new Animated.Value(1)] as const);
  const [played, setPlayed] = useState(false);
  // Leaves once the animation has played and the session is read, whichever comes last.
  const leaving = played && ready;
  const left = useRef(false);

  useEffect(() => {
    onShown();
    if (reduce) {
      logo.setValue(1);
      word.setValue(1);
      tag.setValue(1);
      const timer = setTimeout(() => setPlayed(true), T.still);
      return () => clearTimeout(timer);
    }
    const ease = Easing.out(Easing.cubic);
    const step = (value: Animated.Value, duration: number) => Animated.timing(value, { toValue: 1, duration, easing: ease, useNativeDriver: true });
    const run = Animated.sequence([step(logo, T.logo), step(word, T.wordmark), step(tag, T.tagline), Animated.delay(T.hold)]);
    run.start(({ finished }) => finished && setPlayed(true));
    return () => run.stop();
    // Plays once; `reduce` is read when the intro mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!leaving || left.current) return;
    left.current = true;
    if (reduce) onDone();
    else Animated.timing(fade, { toValue: 0, duration: T.fadeOut, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => onDone());
  }, [leaving, reduce, fade, onDone]);

  const rise = (value: Animated.Value) => ({ opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] });

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}
      pointerEvents={leaving ? "none" : "auto"}
      accessible
      accessibilityLabel={`FinCreador. ${INTRO_TAGLINE}`}
    >
      <Animated.View style={{ opacity: logo, transform: [{ scale: logo.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }}>
        <LogoMark size={LOGO} />
      </Animated.View>
      <Animated.View style={rise(word)}>
        <Text style={styles.wordmark}>
          Fin<Text style={styles.creador}>Creador</Text>
        </Text>
      </Animated.View>
      <Animated.View style={rise(tag)}>
        <Text style={styles.tagline}>{INTRO_TAGLINE}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.nav, alignItems: "center", justifyContent: "center", gap: 16, paddingHorizontal: 32, zIndex: 10 },
  wordmark: { fontFamily: fontFamily.headingExtraBold, fontSize: 30, letterSpacing: -0.5, color: colors.navText, marginTop: 8 },
  creador: { color: colors.accent },
  tagline: { fontFamily: fontFamily.body, fontSize: 14, color: colors.navMuted, textAlign: "center" },
});
