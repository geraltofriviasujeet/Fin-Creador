import type { Href } from "expo-router";
import { ArrowRight } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, FlatList, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { noteWelcomeFinished } from "@fin-creador/api";
import { Text } from "@/components/app-text";
import { useReducedMotion } from "@/components/ds/motion";
import { TutorialCollage } from "@/components/tutorial-collage";
import { getSupabase } from "@/lib/supabase";
import { TUTORIAL_CARDS, TUTORIAL_TITLE, type TutorialCard, tutorialPageAt, tutorialStep } from "@/lib/tutorial";
import { colors, dsText, fontFamily, mobile, spacing } from "@/theme";

// "How FinCreador works" (14.0c, carousel in 14.1): seven pages, swiped left and right or moved
// with the round arrow. Each page: a collage of two tilted mock cards (demo values), the title,
// the text, "Show me". Skip on every page; "Get started" on the last. Reduce motion: the arrow
// jumps without the slide; swiping still works.

const SIDE = spacing[5];

export function Tutorial({ onClose, onShowMe }: { onClose: () => void; onShowMe: (href: Href) => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduce = useReducedMotion();
  const list = useRef<FlatList<TutorialCard>>(null);
  const [index, setIndex] = useState(0);
  const last = index === TUTORIAL_CARDS.length - 1;
  // About 55% of the screen for the picture, a bit less on short phones (iPhone SE).
  const collageHeight = Math.round(height * (height < 700 ? 0.46 : 0.52));

  // The last page was reached (15a-2c, the admin funnel): the database keeps the first time only.
  const noted = useRef(false);
  useEffect(() => {
    if (!last || noted.current) return;
    noted.current = true;
    void noteWelcomeFinished(getSupabase());
  }, [last]);

  const goTo = useCallback(
    (i: number) => {
      setIndex(i);
      list.current?.scrollToOffset({ offset: i * width, animated: !reduce });
    },
    [width, reduce],
  );

  // Android back: the previous page, or close from the first.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (index > 0) goTo(index - 1);
      else onClose();
      return true;
    });
    return () => sub.remove();
  }, [index, goTo, onClose]);

  const onSwiped = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(tutorialPageAt(e.nativeEvent.contentOffset.x, width));

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing[2], paddingBottom: insets.bottom + spacing[3] }]}>
      <Text style={styles.kicker} accessibilityRole="header">
        {TUTORIAL_TITLE}
      </Text>

      <FlatList
        ref={list}
        data={TUTORIAL_CARDS}
        keyExtractor={(c) => c.id}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onSwiped}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        style={styles.pager}
        renderItem={({ item, index: i }) => (
          <View style={[styles.page, { width }]}>
            <TutorialCollage id={item.id} width={width - SIDE * 2} height={collageHeight} />
            <View style={styles.copy}>
              <Text style={styles.title} accessibilityRole="header" accessibilityLabel={`${tutorialStep(i)}. ${item.title}`}>
                {item.title}
              </Text>
              <Text style={styles.body}>{item.body}</Text>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`Show me: ${item.title}`}
                onPress={() => onShowMe(item.href)}
                hitSlop={12}
                style={styles.showMe}
              >
                <Text style={styles.showMeText}>Show me</Text>
              </Pressable>
            </View>
          </View>
        )}
      />

      <View style={styles.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {TUTORIAL_CARDS.map((c, i) => (
          <View key={c.id} style={[styles.dot, i === index && styles.dotOn]} />
        ))}
      </View>

      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Skip the tour" onPress={onClose} hitSlop={12} style={styles.skip}>
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
        {last ? (
          <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.start, pressed && styles.pressed]}>
            <Text style={styles.startText}>Get started</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Next, ${tutorialStep(index + 1)}`}
            onPress={() => goTo(index + 1)}
            style={({ pressed }) => [styles.next, pressed && styles.pressed]}
          >
            <ArrowRight size={24} color={mobile.colors.ink} strokeWidth={2.4} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, gap: spacing[3] },
  kicker: { ...dsText.label, color: colors.muted, textAlign: "center" },
  pager: { flexGrow: 1 },
  page: { paddingHorizontal: SIDE, gap: spacing[5] },
  copy: { alignItems: "center", gap: spacing[2], paddingHorizontal: spacing[2] },
  title: { fontFamily: fontFamily.headingExtraBold, fontSize: mobile.fontSize["2xl"], color: colors.ink, textAlign: "center" },
  body: { ...dsText.body, color: colors.muted, textAlign: "center" },
  showMe: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing[2] },
  showMeText: { fontFamily: fontFamily.bodySemibold, fontSize: mobile.fontSize.sm, color: colors.accentDeep, textDecorationLine: "underline" },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.line },
  dotOn: { width: 18, backgroundColor: colors.ink },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: SIDE },
  skip: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing[2] },
  skipText: { fontFamily: fontFamily.bodySemibold, fontSize: mobile.fontSize.base, color: colors.muted },
  next: { width: 60, height: 60, borderRadius: 30, backgroundColor: mobile.colors.lime, alignItems: "center", justifyContent: "center" },
  start: { minHeight: 56, borderRadius: 28, paddingHorizontal: spacing[6], backgroundColor: mobile.colors.lime, alignItems: "center", justifyContent: "center" },
  startText: { fontFamily: fontFamily.bodyBold, fontSize: mobile.fontSize.base, color: mobile.colors.ink },
  pressed: { opacity: 0.85 },
});
