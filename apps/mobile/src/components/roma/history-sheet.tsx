import type { RomaConversationSummary } from "@fin-creador/api";
import { Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { BottomSheet, Button, Tag } from "@/components/ds";
import { FormMessage } from "@/components/form-message";
import { shortDateInZone } from "@/lib/income-format";
import { type RomaHistory, conversationTag, deleteAllRomaChats, deleteRomaChat, loadRomaHistory } from "@/lib/roma-history";
import { dsText, mobile, spacing } from "@/theme";

// Roma's History (13d PR 4; web: components/roma/roma-chat.tsx's list): past conversations,
// newest first. Tap one to open it in the chat; the bin deletes that one straight away; Delete
// all asks first. The screen mounts it only while open, so it is read fresh each time.

type Load = { kind: "loading" } | { kind: "error" } | { kind: "ok"; history: RomaHistory };

export function RomaHistorySheet({ onClose, onOpen, onDeleted }: {
  onClose: () => void;
  /** Opens a conversation in the chat (the screen reads its turns). */
  onOpen: (conversation: RomaConversationSummary) => void;
  /** A conversation was deleted (null: all of them), so the chat can drop it if it is open. */
  onDeleted: (id: string | null) => void;
}) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void loadRomaHistory().then((history) => live && setLoad(history ? { kind: "ok", history } : { kind: "error" }));
    return () => {
      live = false;
    };
  }, []);

  async function retry() {
    setLoad({ kind: "loading" });
    const history = await loadRomaHistory();
    setLoad(history ? { kind: "ok", history } : { kind: "error" });
  }

  async function remove(c: RomaConversationSummary) {
    setBusy(true);
    setProblem(null);
    const ok = await deleteRomaChat(c.id);
    setBusy(false);
    if (!ok) return setProblem(`We couldn't delete “${c.title}”. Check your connection and try again.`);
    setLoad((l) => (l.kind === "ok" ? { kind: "ok", history: { ...l.history, conversations: l.history.conversations.filter((x) => x.id !== c.id) } } : l));
    onDeleted(c.id);
  }

  async function removeAll() {
    setBusy(true);
    setProblem(null);
    const ok = await deleteAllRomaChats();
    setBusy(false);
    setConfirmAll(false);
    if (!ok) return setProblem("We couldn't delete your conversations. Check your connection and try again.");
    setLoad((l) => (l.kind === "ok" ? { kind: "ok", history: { ...l.history, conversations: [] } } : l));
    onDeleted(null);
  }

  let body;
  if (load.kind === "loading") {
    body = (
      <View style={styles.center} accessibilityLiveRegion="polite">
        <ActivityIndicator color={mobile.colors.ink} />
        <Text style={dsText.caption}>Loading your conversations…</Text>
      </View>
    );
  } else if (load.kind === "error") {
    body = (
      <View style={styles.stack}>
        <FormMessage tone="error" message="We couldn't load your conversations. Check your connection and try again." />
        <Button label="Try again" variant="secondary" size="small" onPress={() => void retry()} />
      </View>
    );
  } else if (load.history.conversations.length === 0) {
    body = (
      <View style={styles.stack} testID="roma-history-empty">
        <Text style={dsText.bodyStrong}>No conversations yet</Text>
        <Text style={styles.muted}>Questions you ask Roma are kept here, so you can come back to them.</Text>
      </View>
    );
  } else if (confirmAll) {
    body = (
      <View style={styles.stack} accessibilityLiveRegion="polite">
        <Text style={dsText.bodyStrong}>Delete all {load.history.conversations.length === 1 ? "1 conversation" : `${load.history.conversations.length} conversations`}?</Text>
        <Text style={styles.muted}>Every question and answer goes. This can’t be undone.</Text>
        <View style={styles.row}>
          <Button label="Delete all" loading={busy} disabled={busy} onPress={() => void removeAll()} />
          <Button label="Cancel" variant="secondary" disabled={busy} onPress={() => setConfirmAll(false)} />
        </View>
      </View>
    );
  } else {
    const { conversations, timeZone } = load.history;
    body = (
      <View style={styles.stack}>
        <View accessibilityLabel="Conversations" testID="roma-history-list">
          {conversations.map((c, i) => {
            const tag = conversationTag(c);
            const when = shortDateInZone(c.lastMessageAt, timeZone);
            return (
              <View key={c.id} style={[styles.item, i === 0 && styles.first]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${c.title}, ${tag ? `${tag}, ` : ""}${when}`}
                  disabled={busy}
                  onPress={() => onOpen(c)}
                  style={({ pressed }) => [styles.open, pressed && styles.pressed]}
                >
                  <Text style={dsText.bodyStrong} numberOfLines={2}>
                    {c.title}
                  </Text>
                  <View style={styles.meta}>
                    <Text style={dsText.caption}>{when}</Text>
                    {tag ? <Tag label={tag} /> : null}
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${c.title}`}
                  disabled={busy}
                  onPress={() => void remove(c)}
                  style={({ pressed }) => [styles.bin, pressed && styles.pressed]}
                >
                  <Trash2 size={20} color={mobile.colors.muted} />
                </Pressable>
              </View>
            );
          })}
        </View>
        <Button label="Delete all" variant="secondary" size="small" disabled={busy} onPress={() => setConfirmAll(true)} />
      </View>
    );
  }

  return (
    <BottomSheet visible title="History" onClose={onClose}>
      <View style={styles.stack} testID="roma-history">
        {problem ? <FormMessage tone="error" message={problem} /> : null}
        {body}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing[3] },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  center: { alignItems: "center", gap: spacing[2], paddingVertical: spacing[5] },
  muted: { ...dsText.body, color: mobile.colors.muted },
  item: { flexDirection: "row", alignItems: "center", gap: spacing[2], borderTopWidth: 1, borderTopColor: mobile.colors.line },
  first: { borderTopWidth: 0 },
  open: { flex: 1, gap: 4, paddingVertical: spacing[3], minHeight: mobile.tapTarget },
  meta: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
  bin: { width: mobile.tapTarget, height: mobile.tapTarget, alignItems: "center", justifyContent: "center", borderRadius: mobile.radius.chip },
  pressed: { opacity: 0.6 },
});
