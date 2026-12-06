import { DELETE_ACCOUNT_WARNING, DELETE_CONFIRM_WORD, confirmsDeletion, deleteMyAccount } from "@fin-creador/api";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { Sheet } from "@/components/income/sheet";
import { TextField } from "@/components/text-field";
import { useToast } from "@/components/toast";
import { signOut } from "@/lib/auth-actions";
import { NETWORK_ERROR } from "@/lib/income-store";
import { getSupabase } from "@/lib/supabase";
import { spacing, text } from "@/theme";

// Settings → Account → Delete account on the phone (14.2). Same wording and rule as the web
// (apps/web/components/settings/delete-account.tsx): type DELETE, the database checks it again
// and deletes the account with all its data, then this device signs out and the router returns
// to sign-in.

export default function DeleteAccountSheet() {
  const toast = useToast();
  const [typed, setTyped] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setFormError(null);
    setFieldError(undefined);
    if (!confirmsDeletion(typed)) {
      setFieldError(`Type ${DELETE_CONFIRM_WORD} to confirm.`);
      return;
    }
    setBusy(true);
    try {
      const result = await deleteMyAccount(getSupabase(), typed);
      if (!result.ok) {
        if (result.field) setFieldError(result.message);
        else setFormError(result.message);
        setBusy(false);
        return;
      }
    } catch {
      setFormError(NETWORK_ERROR);
      setBusy(false);
      return;
    }
    toast.show("Your account and all its data were deleted.");
    await signOut().catch(() => undefined); // the router returns to sign-in when the session ends
  }

  return (
    <Sheet eyebrow="Account" title="Delete your account?">
      <View style={styles.gap}>
        <Text style={text.bodySmall}>{DELETE_ACCOUNT_WARNING}</Text>
        {formError ? <FormMessage tone="error" message={formError} /> : null}
        <TextField
          label={`Type ${DELETE_CONFIRM_WORD} to confirm`}
          value={typed}
          onChangeText={setTyped}
          error={fieldError}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          editable={!busy}
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
        />
        <Button
          label={busy ? "Deleting…" : "Delete my account"}
          variant="danger"
          fullWidth
          loading={busy}
          disabled={!confirmsDeletion(typed)}
          onPress={() => void submit()}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing[4] },
});
