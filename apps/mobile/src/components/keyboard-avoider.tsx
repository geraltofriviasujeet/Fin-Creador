import { type ReactNode, useEffect, useRef, useState } from "react";
import { Keyboard, type KeyboardEvent, Platform, type StyleProp, View, type ViewInstance, type ViewStyle } from "react-native";

/**
 * Keeps its content above the on-screen keyboard on iOS and Android (13e PR 2). Android is
 * edge-to-edge, so the window no longer shrinks for the keyboard and React Native's
 * KeyboardAvoidingView (which measures against its parent, not the screen) left Roma's box
 * and sheet fields under it. This measures the view in the window when the keyboard opens and
 * pads its bottom by exactly the part the keyboard covers, wherever it sits (under a header,
 * above the tab bar, in a Modal). A ScrollView inside then shrinks and keeps the focused
 * field in view.
 */
export function KeyboardAvoider({ style, children, testID }: { style?: StyleProp<ViewStyle>; children: ReactNode; testID?: string }) {
  const ref = useRef<ViewInstance>(null);
  const [bottom, setBottom] = useState(0);

  useEffect(() => {
    if (Platform.OS === "web") return;
    // iOS sends the "will" events ahead of the animation; Android only the "did" events.
    const show = Platform.OS === "ios" ? "keyboardWillChangeFrame" : "keyboardDidShow";
    const hide = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const onShow = (e: KeyboardEvent) => {
      const keyboardTop = e.endCoordinates.screenY;
      ref.current?.measureInWindow((_x, y, _w, h) => setBottom(Math.max(0, Math.round(y + h - keyboardTop))));
    };
    const subs = [Keyboard.addListener(show, onShow), Keyboard.addListener(hide, () => setBottom(0))];
    return () => subs.forEach((s) => s.remove());
  }, []);

  return (
    <View ref={ref} testID={testID} style={[style, bottom > 0 && { paddingBottom: bottom }]}>
      {children}
    </View>
  );
}
