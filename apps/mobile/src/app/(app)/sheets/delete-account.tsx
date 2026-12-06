import {
  DELETE_ACCOUNT_WARNING,
  DELETE_CONFIRM_WORD,
  type DeleteAccountResult,
  confirmsDeletion,
  deleteAfterReauth,
  deleteMyAccount,
  reauthMethod,
  reauthWithPasswordAndDelete,
} from "@fin-creador/api";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/app-text";
import { Button } from "@/components/button";
import { FormMessage } from "@/components/form-message";
import { Sheet } from "@/components/income/sheet";
import { TextField } from "@/components/text-field";
import { useAuth } from "@/lib/auth";
import { deleteAppleAccount } from "@/lib/apple-delete";
import { appleSignIn, signInWithGoogle } from "@/lib/auth-actions";
import { getPublicEnv } from "@/lib/env";
import { NETWORK_ERROR } from "@/lib/income-store";
import { wipeAfterAccountDeletion } from "@/lib/local-wipe";
import { getSupabase } from "@/lib/supabase";
import { spacing, text } from "@/theme";

// Settings → Account → Delete account on the phone (14.2). Same wording and rules as the web
// (apps/web/components/settings/delete-account.tsx): type DELETE; the database checks it again
// and needs a sign-in in the last 15 minutes (FC080), so email accounts re-enter their password
// here and Google accounts sign in with Google again, then the delete is retried. Afterwards
// this phone is signed out and wiped (lib/local-wipe.ts) and "Your account is deleted" shows.
// Sign in with Apple accounts (14.3) always sign in with Apple again first: the fresh code goes
// to the server, which revokes the Apple tokens before deleting (lib/apple-delete.ts).

export default function DeleteAccountSheet() {
  const auth = useAuth();
  const user = auth.status === "signedIn" ? auth.session.user : null;
  const method = user ? reauthMethod(user) : "password";
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [needsReauth, setNeedsReauth] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ confirm?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function deleteWithApple(): Promise<DeleteAccountResult> {
    const supabase = getSupabase();
    const apple = await appleSignIn();
    if (apple.state.status !== "success" || !apple.authorizationCode) {
      return { ok: false, message: apple.state.message ?? "Sign in with Apple didn’t finish, so nothing was deleted." };
    }
    const { data } = await supabase.auth.getSession();
    if (!data.session || data.session.user.id !== user?.id) {
      return { ok: false, message: "That signed in a different account, so nothing was deleted. Check which account you're signed in to." };
    }
    return deleteAppleAccount({ baseUrl: getPublicEnv().webUrl, fetch, accessToken: data.session.access_token }, typed, apple.authorizationCode);
  }

  async function attempt(): Promise<DeleteAccountResult> {
    const supabase = getSupabase();
    if (method === "apple") return deleteWithApple();
    if (!needsReauth || !user) return deleteMyAccount(supabase, typed);
    if (method === "password") return reauthWithPasswordAndDelete(supabase, typed, password);
    const google = await signInWithGoogle();
    if (google.status !== "success") return { ok: false, message: google.message ?? "Google sign-in didn’t finish. Please try again." };
    return deleteAfterReauth(supabase, typed, user.id);
  }

  async function submit() {
    setFormError(null);
    setFieldErrors({});
    if (!confirmsDeletion(typed)) {
      setFieldErrors({ confirm: `Type ${DELETE_CONFIRM_WORD} to confirm.` });
      return;
    }
    setBusy(true);
    let result: DeleteAccountResult;
    try {
      result = await attempt();
    } catch {
      result = { ok: false, message: NETWORK_ERROR };
    }
    if (result.ok) {
      await wipeAfterAccountDeletion(); // the router leaves for "Your account is deleted"
      return;
    }
    setBusy(false);
    if (result.reauth) setNeedsReauth(true);
    if (result.field) setFieldErrors({ [result.field]: result.message });
    else setFormError(result.message);
  }

  const googleStep = needsReauth && method === "google";
  const appleStep = method === "apple";
  const label = busy ? "Deleting…" : appleStep ? "Sign in with Apple and delete" : googleStep ? "Sign in with Google and delete" : "Delete my account";

  return (
    <Sheet eyebrow="Account" title="Delete your account?">
      <View style={styles.gap}>
        <Text style={text.bodySmall}>
          {DELETE_ACCOUNT_WARNING}
          {user?.email ? ` Signed in as ${user.email}.` : ""}
        </Text>
        {formError ? <FormMessage tone={needsReauth ? "info" : "error"} message={formError} /> : null}
        <TextField
          label={`Type ${DELETE_CONFIRM_WORD} to confirm`}
          value={typed}
          onChangeText={setTyped}
          error={fieldErrors.confirm}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          editable={!busy}
          returnKeyType="done"
        />
        {needsReauth && method === "password" ? (
          <TextField
            label="Your password"
            hint="To keep your account safe, enter your password again."
            value={password}
            onChangeText={setPassword}
            error={fieldErrors.password}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            editable={!busy}
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
          />
        ) : null}
        {appleStep ? (
          <Text style={text.bodySmall}>To keep your account safe, sign in with Apple again. FinCreador’s access to your Apple ID is then removed and the account is deleted straight after.</Text>
        ) : null}
        {googleStep ? <Text style={text.bodySmall}>To keep your account safe, sign in with Google again. The account is deleted straight after.</Text> : null}
        <Button
          label={label}
          variant="danger"
          fullWidth
          loading={busy}
          disabled={!confirmsDeletion(typed) || (needsReauth && method === "password" && !password)}
          onPress={() => void submit()}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing[4] },
});
